// Which sets are read on a day, one case for each line of the rule (WU-10, steps 3 and 5).
import { expect, test } from "vitest";
import { setsToRead, type ListedSet, type SavedSet } from "@/jobs/catalogue/pokemon/due.ts";

const TODAY = new Date("2026-12-25T05:30:00Z");
const daysAgo = (days: number) => new Date(TODAY.getTime() - days * 24 * 3_600_000);
/** An old set, read this month. */
const saved = (id: string, more: Partial<SavedSet> = {}): SavedSet => ({ id, cards: 10, hasItalian: true, isRecent: false, readAt: daysAgo(10), ...more });
const listed = (id: string, more: Partial<ListedSet> = {}): ListedSet => ({ id, cards: 10, isItalian: true, ...more });
const read = (sets: SavedSet[], list = sets.map(({ id }) => listed(id))) => setsToRead(list, sets, TODAY);
/** Read today, so it takes the place of the day among the old ones. */
const DONE = saved("done", { readAt: daysAgo(0) });

test("a new set, another number of cards and an Italian name that was missing", () => {
  const sets = [DONE, saved("same"), saved("grown"), saved("translated", { hasItalian: false }), saved("only-english", { hasItalian: false }), saved("without-cards", { readAt: undefined })];
  const list = [listed("done"), listed("same"), listed("new"), listed("grown", { cards: 11 }), listed("translated"), listed("only-english", { isItalian: false }), listed("without-cards")];
  expect(read(sets, list)).toEqual(["new", "grown", "translated", "without-cards"]);
});

test("a recent one every day, once a day", () => {
  const recent = { isRecent: true };
  expect(read([DONE, saved("a", { ...recent, readAt: daysAgo(0.001) }), saved("b", { ...recent, readAt: daysAgo(-0.1) }), saved("c", { ...recent, readAt: daysAgo(3) })])).toEqual(["a", "c"]);
});

test("one that is not listed any more is not asked", () => expect(read([DONE, saved("gone", { isRecent: true })], [listed("done")])).toEqual([]));

test("of the others a thirtieth each day, the oldest reading first, so all of them in a month", () => {
  let sets = Array.from({ length: 205 }, (_, i) => saved(`set-${i}`, { readAt: daysAgo(1 + i / 1000) }));
  const at = (day: number) => new Date(TODAY.getTime() + day * 24 * 3_600_000);
  const longest = new Map(sets.map(({ id }) => [id, 0]));
  for (let day = 0; day < 90; day++) {
    const ids = setsToRead(sets.map(({ id }) => listed(id)), sets, at(day));
    expect(ids).toHaveLength(7);
    for (const { id, readAt } of sets) longest.set(id, Math.max(longest.get(id)!, Math.round((at(day).getTime() - readAt!.getTime()) / 86_400_000)));
    sets = sets.map((set) => (ids.includes(set.id) ? { ...set, readAt: at(day) } : set));
    expect(setsToRead(sets.map(({ id }) => listed(id)), sets, at(day))).toEqual([]); // nothing more on the same day
  }
  expect(Math.max(...longest.values())).toBeLessThanOrEqual(30);
});

test("after a failure the same day only what is missing", () => {
  const sets = Array.from({ length: 60 }, (_, i) => saved(`set-${i}`, { readAt: daysAgo(20 + i) }));
  expect(read(sets)).toEqual(["set-59", "set-58"]);
  expect(read(sets.map((set) => (set.id === "set-58" ? { ...set, readAt: daysAgo(0) } : set)))).toEqual(["set-59"]);
});
