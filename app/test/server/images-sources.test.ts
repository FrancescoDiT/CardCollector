// How much a source is asked: at the same time, in a second, and when it refuses or is down.
import { beforeEach, expect, test, vi } from "vitest";
import { ask, isClosed } from "@/server/images/sources.ts";
import { asked, addresses, every, open, picture, replies, withSources } from "./images.help.ts";

withSources();
const log = vi.spyOn(console, "log");
const clock = { ahead: 0 };
const now = Date.now;
beforeEach(() => {
  log.mockReset().mockImplementation(() => {});
  clock.ahead = 0;
  vi.spyOn(Date, "now").mockImplementation(() => now() + clock.ahead);
});

const YGO = "https://images.ygoprodeck.com";
const of = (site: string, n: number) => Array.from({ length: n }, (_, i) => `${site}/${i}`);
const read = (address: string) => ask(address, async (bytes) => ({ size: bytes.length }));
const all = (addresses: string[]) => Promise.all(addresses.map(read));
const lines = () => log.mock.calls.map(([text]) => JSON.parse(text as string) as object);

test("sixty pictures together: two at a time and ten in a second, for each source by itself", async () => {
  every.reply = { body: await picture(), after: 20 };
  const start = now();
  const other = all(of("https://assets.tcgdex.net", 5)).then(() => now() - start);
  expect(await all(of(YGO, 60))).toHaveLength(60);
  expect(await other).toBeLessThan(4000); // the line of the first source is not theirs
  const begun = asked.filter(({ address }) => address.startsWith(YGO));
  expect(begun).toHaveLength(60);
  for (const [i, { address }] of begun.entries()) expect(Math.abs(Number(address.split("/").at(-1)) - i)).toBeLessThanOrEqual(1); // in line, two by two
  // A request can arrive late on a busy computer, and then the next ones seem nearer to it
  for (const [i, { at }] of begun.slice(10).entries()) expect(at - begun[i]!.at).toBeGreaterThan(500);
  expect(begun.at(-1)!.at - start).toBeGreaterThan(4900);
  expect(now() - start).toBeLessThan(8000 * Number(process.env.SLOWER || 1));
  expect(open.most).toBeLessThanOrEqual(4);
});

test("the two sites of Scryfall are one source", async () => {
  every.reply = { body: "x", after: 30 };
  await all([...of("https://cards.scryfall.io", 5), ...of("https://svgs.scryfall.io", 5)]);
  expect(open.most).toBe(2);
});

test.each([403, 429])("after a %i the source is left alone for an hour, and the others are not", async (status) => {
  replies.set(`${YGO}/0`, { status });
  every.reply = { body: "x", after: 20 };
  const answers = await all(of(YGO, 20));
  expect(answers.filter((answer) => answer === "closed").length).toBeGreaterThanOrEqual(17); // who was in line gets the answer at once
  const { length } = asked;
  expect([length <= 3, await read(`${YGO}/later`), asked.length]).toEqual([true, "closed", length]);
  expect(await read("https://assets.tcgdex.net/1")).toEqual({ size: 1 });
  expect(lines()).toEqual([{ at: expect.any(String), source: "ygoprodeck", result: "left alone", minutes: 60, reason: `answered ${status}` }]);
  clock.ahead = 59 * 60_000;
  expect(isClosed("ygoprodeck")).toBe(true);
  clock.ahead = 61 * 60_000;
  expect(await read(`${YGO}/later`)).toEqual({ size: 1 });
});

test("after five failures in a row the source is left alone for ten minutes", async () => {
  const bad = (address: string) => ask(address, async () => { throw new Error("not a picture"); });
  every.reply = { body: "<!doctype html>" };
  for (const address of of(YGO, 4)) expect(await bad(address)).toBe("failed");
  expect(await read(`${YGO}/good`)).toEqual({ size: 15 }); // a good answer in between: they are counted again from the start
  for (const address of of(YGO, 4)) expect(await bad(address)).toBe("failed");
  replies.set(`${YGO}/nowhere`, { status: 404 });
  expect(await read(`${YGO}/nowhere`)).toBe("none"); // a 404 is a good answer too
  for (const address of of(YGO, 5)) expect(await bad(address)).toBe("failed");
  const { length } = asked;
  expect(await read(`${YGO}/good`)).toBe("closed");
  expect(asked).toHaveLength(length);
  clock.ahead = 11 * 60_000;
  expect(await read(`${YGO}/good`)).toEqual({ size: 15 });
});

test("a source that does not answer in ten seconds, or stops in the middle, has failed", async () => {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const spy = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => timeout(ms / 50));
  replies.set(`${YGO}/0`, { silent: true });
  replies.set(`${YGO}/1`, { headers: { "Content-Length": "1000" }, body: "half" });
  expect(await all(of(YGO, 2))).toEqual(["failed", "failed"]);
  expect(spy).toHaveBeenCalledWith(10_000);
  spy.mockRestore();
});

test("an address that is not of a source is not asked", async () => {
  expect(await read("https://pictures.example.com/1.jpg")).toBe("none");
  expect(addresses()).toEqual([]);
});
