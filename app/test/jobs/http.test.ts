// Asking a source, against a small server that answers what a test tells it.
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { source, SourceError } from "@/jobs/http.ts";

type Reply = (response: ServerResponse, request: IncomingMessage) => void;
let replies: Reply[] = [];
let seen: { at: number; headers: IncomingMessage["headers"] }[] = [];
/** The first request has the first answer, and the last answer is for all the others. */
const server = createServer((request, response) => {
  seen.push({ at: Date.now(), headers: request.headers });
  (replies.length > 1 ? replies.shift()! : replies[0]!)(response, request);
});
let address = "";
let folder = "";
beforeAll(async () => {
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/cards`;
  folder = await mkdtemp(join(tmpdir(), "cards-"));
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await rm(folder, { recursive: true });
});
beforeEach(() => void (seen = []));

const says = (status: number, body = "", headers = {}): Reply => (response) => void response.writeHead(status, headers).end(body);
const silent: Reply = () => {};
const cut: Reply = (response) => {
  response.writeHead(200, { "Content-Length": "1000" }).write("half");
  setTimeout(() => response.destroy(), 20);
};
const running = new AbortController().signal;
const quick = { perSecond: 1000, signal: running, waits: [10, 10], afterTooMany: 50, silence: 200 };

test("says who asks, and with whom to talk when the source wants it", async () => {
  replies = [says(200, `{"cards":[1]}`)];
  expect(await source({ ...quick, headers: { Accept: "application/json" } }).json(address)).toEqual({ cards: [1] });
  await source({ ...quick, contact: "somebody" }).text(address);
  expect(seen[0]!.headers).toMatchObject({ "user-agent": "cardcollector/0.1", accept: "application/json" });
  expect(seen[1]!.headers).toMatchObject({ "user-agent": "cardcollector/0.1 (somebody)", accept: "*/*" });
});

test("keeps its pace, also with requests that start together", async () => {
  replies = [says(200, "ok")];
  const { text } = source({ ...quick, perSecond: 20 });
  await Promise.all(Array.from({ length: 6 }, () => text(address)));
  const between = seen.slice(1).map(({ at }, i) => at - seen[i]!.at);
  expect(Math.min(...between)).toBeGreaterThanOrEqual(40); // 50, less what the clock and the network can take away
  expect(seen.at(-1)!.at - seen[0]!.at).toBeGreaterThanOrEqual(240);
});

test("tries again after an error of the server, a line cut in the middle and a silence, and then says what it was", async () => {
  replies = [says(503), cut, says(200, "at last")];
  expect(await source(quick).text(address)).toBe("at last");
  for (const [reply, reason, status] of [[says(500), "answered 500", 500], [silent, "nothing for 0.2 seconds", null], [cut, "", null]] as const) {
    replies = [reply];
    seen = [];
    const error = await source(quick).text(address).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(SourceError);
    expect(error).toMatchObject({ status, message: expect.stringContaining(`${address}: ${reason}`) });
    expect(seen).toHaveLength(3);
  }
  const nobody = await source(quick).text("http://127.0.0.1:1/").catch((thrown: Error) => thrown.message);
  expect(nobody).toMatch(/^http:\/\/127\.0\.0\.1:1\/: ./);
});

test("an answer that will not change is not asked again", async () => {
  replies = [says(404)];
  expect(await source(quick).jsonIfThere(address)).toBeNull();
  await expect(source(quick).json(address)).rejects.toMatchObject({ status: 404 });
  expect(seen).toHaveLength(2);
  replies = [says(200, "<html>")];
  await expect(source(quick).json(address)).rejects.toThrow("not JSON");
});

test("too many requests: everybody waits as long as the answer says, and never less than the least", async () => {
  replies = [says(429, "", { "Retry-After": "1" }), says(200, "ok")];
  const { text } = source({ ...quick, perSecond: 20 });
  await Promise.all([text(address), text(address), text(address)]); // the two others are already in line when the answer arrives
  expect(seen.slice(1).map(({ at }) => at - seen[0]!.at >= 990)).toEqual([true, true, true]);

  seen = [];
  replies = [says(429), says(200, "ok")];
  await source(quick).text(address);
  expect(seen[1]!.at - seen[0]!.at).toBeGreaterThanOrEqual(49);

  seen = [];
  replies = [says(429, "", { "Retry-After": "3600" })];
  await expect(source(quick).text(address)).rejects.toMatchObject({ status: 429 });
  expect(seen).toHaveLength(1);
});

test("stops at once when the program stops, also while it waits", async () => {
  const stop = new AbortController();
  const reason = new Error("stopped before the end");
  replies = [silent];
  const asked = source({ ...quick, signal: stop.signal, silence: 60_000 }).text(address);
  const waiting = source({ ...quick, signal: stop.signal, perSecond: 0.001 });
  void waiting.text(address).catch(() => {});
  const second = waiting.text(address);
  setTimeout(() => stop.abort(reason), 50);
  await expect(asked).rejects.toBe(reason);
  await expect(second).rejects.toBe(reason);
});

test("a file is there only when it is whole", async () => {
  const path = join(folder, "new", "cards.json");
  replies = [cut];
  await expect(source(quick).save(address, path)).rejects.toBeInstanceOf(SourceError);
  expect(await readdir(join(folder, "new"))).toEqual([]);
  // slower than the limit for a silence, but never silent
  replies = [cut, (response) => {
    let left = 4;
    const timer = setInterval(() => (left-- > 0 ? response.write("piece ") : (clearInterval(timer), response.end())), 100);
  }];
  await source(quick).save(address, path);
  expect(await readFile(path, "utf8")).toBe("piece piece piece piece ");
  expect(existsSync(`${path}.partial`)).toBe(false);
});
