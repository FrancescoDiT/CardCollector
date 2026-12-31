// What the browser does with a call, tried without a browser and without a database.
import { afterEach, expect, test, vi } from "vitest";
import { byCode } from "@/contracts/catalogue.ts";
import type { Call, Result } from "@/contracts/core.ts";
import { card, readAgain } from "@/contracts/images.ts";
import * as photos from "@/contracts/photos.ts";
import { create } from "@/contracts/places.ts";
import { DRAWN_FOR } from "@/lib/asked.ts";
import { addressOf, read, sender, sendFile, setDrawnFor } from "@/lib/calls.ts";

type Create = typeof create;
const box = { name: "Box", kind: "box" as const };
const yes: Result<Create> = { ok: true, data: create.output.parse({ place: { placeId: "1", ...box, copies: 0, freeCopies: 0, collections: [] } }), changeId: null };
const no = (code: "busy" | "nameTaken" | "signedOut"): Result<Create> => ({ ok: false, error: { code, details: {} } });
const lost = new TypeError("Failed to fetch");

/** A server that answers in this order, and keeps the calls. */
function server(...answers: (Result<Create> | Error)[]) {
  const calls: Call<Create>[] = [];
  const send = sender<Create>(async (call) => {
    calls.push(call);
    const answer = answers.shift()!;
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { send, numbers: () => calls.map(({ changeId }) => changeId) };
}
/** Which presses had the same number, as letters: "aab". */
const letters = (numbers: string[]) => numbers.map((number) => "abcdef"[numbers.indexOf(number)]).join("");

afterEach(() => vi.unstubAllGlobals());

test("without a sure answer the same input keeps its number, until an answer arrives", async () => {
  const { send, numbers } = server(lost, no("busy"), yes, yes);
  expect(await send(box)).toEqual({ ok: false, error: { code: "noAnswer", details: {} } });
  expect(await send(box)).toEqual(no("busy"));
  expect(await send(box)).toEqual(yes);
  expect(await send(box)).toEqual(yes);
  expect(letters(numbers())).toBe("aaad");
});

test("a session that ends after a lost answer does not make the same press another change", async () => {
  const { send, numbers } = server(lost, no("signedOut"), yes);
  for (let press = 0; press < 3; press++) await send(box);
  expect(letters(numbers())).toBe("aaa");
});

test("two presses that both lose their answer keep two numbers, and each one is sent again once", async () => {
  const { send, numbers } = server(lost, lost, yes, yes, yes);
  await Promise.all([send(box), send(box)]);
  await send(box);
  await send(box);
  await send(box);
  expect(letters(numbers())).toBe("ababe");
});

test("another input, a clear refusal and a quick second press are other changes", async () => {
  const { send, numbers } = server(lost, no("nameTaken"), no("nameTaken"), yes, yes);
  await send(box);
  await send({ ...box, name: "Box 2" });
  await send(box);
  await Promise.all([send(box), send(box)]);
  expect(letters(numbers())).toBe("abcde");
});

test("every change, live reading and file says for whom its page was drawn", async () => {
  const people: unknown[] = [];
  vi.stubGlobal("fetch", async (_: string, { headers }: RequestInit) => (people.push(headers), Response.json({ ok: true, data: [], changeId: null })));
  const send = sender<Create>(async (_, drawnFor) => (people.push(drawnFor), yes));
  const all = async () => {
    await send(box);
    await read(byCode, { set: "MEW", number: "1" });
    await sendFile(readAgain, { printingId: "7", lang: "it" });
  };
  await all();
  setDrawnFor("1");
  await all();
  setDrawnFor(null);
  expect(people).toEqual([null, {}, {}, "1", { [DRAWN_FOR]: "1" }, { [DRAWN_FOR]: "1" }]);
});

test("a live reading: its answer, no answer, a page of a proxy, and one that a newer one has cancelled", async () => {
  const asked: string[] = [];
  const answers = (reply: () => Promise<Response>) => vi.stubGlobal("fetch", (address: string) => (asked.push(address), reply()));
  const search = (signal?: AbortSignal) => read(byCode, { set: "MEW", number: "199/165" }, signal);
  answers(async () => Response.json({ ok: true, data: [], changeId: null }));
  expect(await search()).toMatchObject({ ok: true });
  expect(asked[0]).toBe(`/api/read/catalogue.byCode?input=${encodeURIComponent('{"set":"MEW","number":"199/165"}')}`);
  answers(async () => new Response("<h1>502</h1>"));
  expect(await search()).toMatchObject({ error: { code: "noAnswer" } });
  answers(() => Promise.reject(lost));
  expect(await search()).toMatchObject({ error: { code: "noAnswer" } });
  expect(await search(AbortSignal.abort())).toBeNull();
});

test("the address of a file, and a file that is sent", async () => {
  expect(addressOf(card, { printingId: "12", lang: "zh-Hans", size: "small" })).toBe("/api/images/12/zh-Hans/small");
  const fetched = vi.fn(async () => Response.json({ ok: true, data: {}, changeId: null }));
  vi.stubGlobal("fetch", fetched);
  const file = new Blob(["a"]);
  const uploadId = crypto.randomUUID();
  await sendFile(photos.add, { holdingId: "7", uploadId }, file);
  expect(fetched).toHaveBeenCalledWith(`/api/photos?holdingId=7&uploadId=${uploadId}`, { method: "POST", body: file, headers: {} });
  await sendFile(readAgain, { printingId: "7", lang: "it" });
  expect(fetched).toHaveBeenLastCalledWith("/api/images/7/it", { method: "POST", body: undefined, headers: {} });
});
