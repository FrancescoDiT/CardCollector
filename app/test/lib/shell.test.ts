// What of the shell can be tried without a browser.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { known } from "@/components/app/later.tsx";
import { pocketsOf, startFor } from "@/components/binder/pockets.ts";
import { laid, type Move } from "@/features/collections/moves.ts";

// ---------- the pockets with the moves on top ----------

const versionOf = (pocket: string | null | undefined) => pocket ?? null;
const swapped = (pockets: (string | null)[], from: number, to: number) => {
  const now = [...pockets, ...Array<null>(Math.max(0, Math.max(from, to) + 1 - pockets.length)).fill(null)];
  [now[from], now[to]] = [now[to]!, now[from]!];
  while (now.at(-1) === null) now.pop();
  return now;
};
const moveOf = (pockets: (string | null)[], from: number, to: number): Move<string> => ({ n: 0, card: pockets[from]!, other: pockets[to] ?? null, held: pockets[from]!, there: pockets[to] ?? null, from, to });

test("a move shows its two cards exchanged, also with an empty pocket and past the end", () => {
  expect(laid(["a", "b", "c"], [moveOf(["a", "b", "c"], 0, 2)], versionOf)).toEqual(["c", "b", "a"]);
  expect(laid(["a", null, "c"], [moveOf(["a", null, "c"], 2, 1)], versionOf)).toEqual(["a", "c"]);
  expect(laid(["a", "b"], [moveOf(["a", "b"], 0, 4)], versionOf)).toEqual([null, "b", null, null, "a"]);
});

test("an answer that has some of the moves already gives the same pockets", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let tried = 0;
  for (let story = 0; story < 3000; story++) {
    const answers = [Array.from({ length: 1 + random(12) }, (_, i) => (random(4) ? `card${i}` : null))];
    const moves: Move<string>[] = [];
    const moved = new Set<string>();
    for (let i = 0; i < 1 + random(5); i++) {
      const now = answers.at(-1)!;
      // Each card moves once. One that goes away and comes back makes an answer that nobody can tell from an old one: so the screen asks again after the last move.
      const free = now.flatMap((card, place) => (card && !moved.has(card) ? [place] : []));
      if (free.length === 0) break;
      const from = free[random(free.length)]!;
      const to = random(14);
      if (from === to || (now[to] && moved.has(now[to]))) continue;
      for (const card of [now[from], now[to]]) if (card) moved.add(card);
      moves.push(moveOf(now, from, to));
      answers.push(swapped(now, from, to));
    }
    if (moves.length === 0) continue;
    for (const answer of answers) expect(laid(answer, moves, versionOf)).toEqual(answers.at(-1));
    tried++;
  }
  expect(tried).toBeGreaterThan(2000);
});

test("a move whose cards are elsewhere does nothing", () => {
  const move = moveOf(["a", "b"], 0, 1);
  expect(laid(["b", "a"], [move], versionOf)).toEqual(["b", "a"]);
  expect(laid(["c", "b"], [move], versionOf)).toEqual(["c", "b"]);
  expect(laid(["a", "c"], [move], versionOf)).toEqual(["a", "c"]);
  expect(laid(["a", null, "b"], [move], versionOf)).toEqual(["a", null, "b"]);
});

test("an answer without one of the two pages shows the card where it was put down", () => {
  const read = [undefined, undefined, "x", null, "y"]; // the first two pockets are on a page that nobody has read
  const put: Move<string> = { n: 1, card: "a", other: "x", held: "a", there: "x", from: 0, to: 2 };
  expect(laid(read, [put], versionOf)).toEqual(["x", undefined, "a", null, "y"]);
  expect(laid(read, [{ ...put, other: null, there: null, to: 3 }], versionOf)).toEqual([null, undefined, "x", "a", "y"]);
  // The answer has the move already.
  expect(laid([undefined, undefined, "a", null, "y"], [put], versionOf)).toEqual([undefined, undefined, "a", null, "y"]);
  // The same card was moved again, and an answer that has both moves comes in between.
  expect(laid([undefined, undefined, null, "a", "y"], [{ ...put, other: null, there: null }, { n: 2, card: "a", other: null, held: "a", there: null, from: 2, to: 3 }], versionOf)).toEqual([undefined, undefined, null, "a", "y"]);
  // Taken from an open page to one that is not read any more.
  expect(laid(["b", undefined], [{ n: 1, card: "b", other: "q", held: "b", there: "q", from: 0, to: 1 }], versionOf)).toEqual(["q", "b"]);
});

test("the pages of a binder that the answer does not have are not read, and are not empty", () => {
  const page = (n: number, card: string | null) => ({ page: n, pockets: Array.from({ length: 9 }, (_, i) => (i === 0 ? card : null)) });
  const all = pocketsOf({ pages: 4, sheets: [page(2, "a"), page(3, null)] }, (pocket) => pocket);
  expect(all).toHaveLength(36);
  expect([all[8], all[9], all[10], all[18], all[27]]).toEqual([undefined, "a", null, null, undefined]);
  expect(pocketsOf({ pages: 2, sheets: [page(1, "a"), page(2, null)] }, (pocket) => pocket)).toEqual(["a"]);
  // The card list sends the last page without its empty pockets.
  expect(pocketsOf({ pages: 2, sheets: [{ page: 2, pockets: ["b", "c"] }] }, (pocket) => pocket)).toEqual([...Array(9).fill(undefined), "b", "c"]);
});

test("the answer for the open pages has the ones that a turn brings", () => {
  for (let page = 1; page < 60; page++) {
    const first = startFor(page);
    for (const near of [page - 2, page - 1, page, page + 1, page + 2]) if (near > 0) expect(near >= first && near < first + 8).toBe(true);
    if (page % 2) expect(page + 3 < first + 8).toBe(true); // two facing pages, and the two after them
  }
  expect([1, 5, 6, 7, 8, 11].map(startFor)).toEqual([1, 1, 1, 5, 5, 9]);
});

// ---------- the error of a block ----------

test("the browser knows the code and the reference of an error, and nothing else", () => {
  expect(known({ digest: "busy" })).toEqual({ code: "busy", reference: undefined });
  expect(known({ digest: "unexpected:9f1c2a" })).toEqual({ code: "unexpected", reference: "9f1c2a" });
  expect(known({ digest: "2338412345" })).toEqual({ code: "unexpected", reference: "2338412345" });
  expect(known(new Error("password=1234"))).toEqual({ code: "unexpected", reference: undefined });
  expect(known(Object.assign(new Error("a file is gone"), { name: "ChunkLoadError" }))).toEqual({ code: "oldPage" });
});

// ---------- the page is asked for only when nothing gets lost by it ----------

let online: (() => void)[] = [];
beforeEach(() => {
  online = [];
  vi.resetModules(); // it remembers what is still to ask
  vi.stubGlobal("addEventListener", (_: string, what: () => void) => online.push(what));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const answers = (...all: (number | "none")[]) => vi.stubGlobal("fetch", () => { const one = all.shift(); return one === "none" ? Promise.reject(new TypeError("no connection")) : Promise.resolve(new Response("", { status: one, headers: { "x-app-build": "one" } })); });

test("with a good answer the page is asked for at once", async () => {
  const { whenThere } = await import("@/lib/reread.ts");
  answers(200);
  const ask = vi.fn();
  expect(await whenThere(ask)).toBe("here");
  expect(ask).toHaveBeenCalledTimes(1);
  expect(online).toHaveLength(0);
});

test("without one the server is looked for every five seconds, until it answers, and only the last question of each kind is asked", async () => {
  vi.useFakeTimers();
  const { whenThere } = await import("@/lib/reread.ts");
  answers("none", 503, "none", 503, 200, 200);
  const [first, second, back] = [vi.fn(), vi.fn(), vi.fn()];
  expect(await whenThere(first)).toBe("noAnswer");
  expect(await whenThere(second)).toBe("noAnswer");
  expect(await whenThere(back, "back")).toBe("noAnswer");
  await vi.advanceTimersByTimeAsync(5000);
  expect(second).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5000);
  expect([first, second, back].map((ask) => ask.mock.calls.length)).toEqual([0, 1, 1]);
  await vi.advanceTimersByTimeAsync(60_000);
  expect([first, second, back].map((ask) => ask.mock.calls.length)).toEqual([0, 1, 1]);
});

test("the connection that is back does not wait for the five seconds, and what was asked in the meantime takes the place of the one that waited", async () => {
  vi.useFakeTimers();
  const { whenThere } = await import("@/lib/reread.ts");
  answers("none", 200, "none", 200, 200);
  const [first, second, third] = [vi.fn(), vi.fn(), vi.fn()];
  await whenThere(first);
  online[0]!();
  await vi.advanceTimersByTimeAsync(0);
  expect(first).toHaveBeenCalledTimes(1);
  await whenThere(second);
  expect(await whenThere(third)).toBe("here");
  await vi.advanceTimersByTimeAsync(60_000);
  expect([first, second, third].map((ask) => ask.mock.calls.length)).toEqual([1, 0, 1]);
  expect(online).toHaveLength(1);
});

test("the page of a proxy is no answer", async () => {
  vi.useFakeTimers();
  const { whenThere } = await import("@/lib/reread.ts");
  vi.stubGlobal("fetch", () => Promise.resolve(new Response("<html>Sign in to this Wi-Fi</html>")));
  const ask = vi.fn();
  expect(await whenThere(ask)).toBe("noAnswer");
  expect(ask).not.toHaveBeenCalled();
});

test("with an ended session, and with another build of the app, nothing is asked and nobody goes on looking", async () => {
  vi.useFakeTimers();
  const { whenThere } = await import("@/lib/reread.ts");
  const { setBuild } = await import("@/lib/build.ts");
  setBuild("one");
  const [first, second] = [vi.fn(), vi.fn()];
  answers(401, 200);
  expect(await whenThere(first)).toBe("signedOut");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(first).not.toHaveBeenCalled();
  expect(await whenThere(second, "back")).toBe("here"); // after the sign in the question that waited is asked too
  expect([first, second].map((ask) => ask.mock.calls.length)).toEqual([1, 1]);
  setBuild("two"); // a page drawn by the new server does not change the code that runs here
  answers(200, 200);
  expect(await whenThere(first)).toBe("here");
  vi.stubGlobal("fetch", () => Promise.resolve(new Response("ok", { headers: { "x-app-build": "two" } })));
  expect(await whenThere(second)).toBe("oldPage");
  await vi.advanceTimersByTimeAsync(60_000);
  expect([first, second].map((ask) => ask.mock.calls.length)).toEqual([2, 1]);
});
