// The doors of the server, for every operation of the list: the Server Actions, the route of the live readings, the routes of the files and the pages.
import { beforeEach, expect, test, vi } from "vitest";
import type { FileRoute, Reading, Writing } from "@/contracts/core.ts";
import { DRAWN_FOR } from "@/lib/asked.ts";
import { operations as all } from "@/server/all.ts";
import { undo } from "@/server/changes/changes.ts";
import { action, health, pageData, readRoute, serve } from "@/server/next.ts";
import type { Viewer } from "@/server/session.ts";
import { anna, call, mario, refused } from "./help.ts";

/** What the browser has sent, and who is signed in. */
const now = vi.hoisted(() => ({ headers: {} as Record<string, string>, viewer: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(now.headers), cookies: async () => ({ get: () => undefined, set: () => {} }) }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => {
  const stop = (what: string) => (to = "") => { throw new Error(`${what} ${to}`.trim()); };
  return { redirect: stop("redirect"), notFound: stop("notFound") };
});
vi.mock("@/server/session.ts", async (original) => ({ ...(await original<object>()), viewerNow: async () => now.viewer }));

const HERE = { host: "localhost:3100", origin: "http://localhost:3100" };
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  Object.assign(now, { headers: HERE, viewer: null });
});

const operations = [...all, undo];
type Kind<Op> = ((...values: never[]) => Promise<never>) & { contract: Op };
const of = <Op extends Reading | Writing | FileRoute>(kind: Op["kind"]) =>
  operations.filter(({ contract }) => contract.kind === kind && contract.who !== "guest").map((one) => [one.contract.name, one as unknown as Kind<Op>] as const);
const writings = of<Writing>("writing");
const files = of<FileRoute>("file");
const nothing = { params: Promise.resolve({}) };

test.each(writings)("%s asks for a session, and only from a page of the app", async (_, write) => {
  const press = action(write as never) as (call: object, drawnFor: string | null) => Promise<unknown>;
  expect(await press(call({}), null)).toEqual(refused("signedOut"));
  now.viewer = mario;
  expect(await press(call({}), anna.userId)).toEqual(refused("signedOut")); // the page was drawn for somebody else
  for (const headers of [{ host: HERE.host }, { ...HERE, origin: "https://other.example.com" }, { ...HERE, origin: "null" }]) {
    now.headers = headers as typeof HERE;
    expect(await press(call({}), mario.userId)).toEqual(refused("wrongOrigin"));
  }
});

test.each(of<Reading>("reading"))("%s asks for a session, from the browser and from a page", async (name, read) => {
  const get = readRoute(operations);
  const ask = () => get(new Request(`http://localhost:3100/api/read/${name}`), { params: Promise.resolve({ operation: name }) });
  const answer = await ask();
  expect([answer.status, await answer.json()]).toEqual([401, refused("signedOut")]);
  if (!read.contract.live) {
    now.viewer = mario;
    expect((await ask()).status).toBe(404);
    now.viewer = null;
  }
  await expect(pageData((viewer: Viewer) => read(viewer as never, {} as never))).rejects.toThrow("redirect /login");
});

test.runIf(files.length > 0).each(files)("%s asks for a session, and a file is sent only from a page of the app", async (_, file) => {
  const { method } = file.contract;
  const door = serve(file as never);
  const ask = (headers: object) => door(new Request("http://localhost:3100/api/file", { method, headers: { ...headers } }), nothing);
  expect((await ask(HERE)).status).toBe(401);
  now.viewer = mario;
  if (method === "POST") expect((await ask({ ...HERE, origin: "https://other.example.com" })).status).toBe(403);
});

test("a writing has no address in the route of the readings", async () => {
  now.viewer = mario;
  for (const [name] of writings) expect((await readRoute(operations)(new Request("http://localhost:3100/"), { params: Promise.resolve({ operation: name }) })).status).toBe(404);
});

test("an open page learns from /api/health that its session is over", async () => {
  const ask = async (headers = {}) => (await health(new Request("http://localhost:3100/api/health", { headers }))).status;
  expect([await ask(), await ask({ [DRAWN_FOR]: mario.userId })]).toEqual([200, 401]);
  now.viewer = mario;
  expect([await ask({ [DRAWN_FOR]: mario.userId }), await ask({ [DRAWN_FOR]: anna.userId })]).toEqual([200, 401]);
});
