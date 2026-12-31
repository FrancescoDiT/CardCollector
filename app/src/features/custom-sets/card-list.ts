// The cards that the window of a custom set has chosen, in their order, with the lists before them for its own undo.
import { useState } from "react";
import type { OutputOf } from "@/contracts/core.ts";
import { MAX_CARDS, type draft } from "@/contracts/custom-sets.ts";
import type { Language } from "@/i18n/texts.ts";

/** A card of the window. What a search finds has more, and can be one. */
export type Card = OutputOf<typeof draft>["cards"][number];
export const SORTS = ["byName", "byNumber", "byPrice"] as const;
export type Sort = (typeof SORTS)[number];

const sameList = (one: readonly Card[], other: readonly Card[]) => one.length === other.length && one.every(({ printingId }, i) => printingId === other[i]!.printingId);

/** From the oldest expansion and in the order of the numbers, as the server does for the cards that "Add all" brings. */
export function sorted(cards: readonly Card[], by: Sort, language: Language): Card[] {
  const words = new Intl.Collator(language, { numeric: true });
  const day = ({ set }: Card) => set.releasedOn ?? "9999";
  const byNumber = (a: Card, b: Card) =>
    day(a).localeCompare(day(b)) || words.compare(a.set.setId, b.set.setId) || words.compare(a.number, b.number) || words.compare(a.printingId, b.printingId);
  const first: Record<Sort, (a: Card, b: Card) => number> = {
    byName: (a, b) => words.compare(a.name.text, b.name.text),
    byNumber: () => 0,
    byPrice: (a, b) => Number(b.lowest ?? -1) - Number(a.lowest ?? -1),
  };
  return cards.toSorted((a, b) => first[by](a, b) || byNumber(a, b));
}

/** The same list with one card in another place. */
export function moved<One>(all: readonly One[], from: number, to: number): One[] {
  const next = all.toSpliced(from, 1);
  next.splice(to, 0, all[from]!);
  return next;
}

/** `change` gets the list of that moment, so two quick presses are both counted. What makes no difference is not a change to undo. */
export function useCardList(first: readonly Card[]) {
  const [{ cards, past }, setList] = useState<{ cards: readonly Card[]; past: readonly (readonly Card[])[] }>({ cards: first, past: [] });
  const change = (next: (cards: readonly Card[]) => readonly Card[]) =>
    setList((now) => {
      const cards = next(now.cards);
      return sameList(cards, now.cards) ? now : { cards, past: [...now.past, now.cards] };
    });
  return {
    cards,
    changed: !sameList(cards, first),
    canUndo: past.length > 0,
    undo: () => setList((now) => ({ cards: now.past.at(-1) ?? now.cards, past: now.past.slice(0, -1) })),
    change,
    /** New cards go last, and only as many as there is room for. */
    add: (some: readonly Card[]) => change((now) => {
      const inside = new Set(now.map(({ printingId }) => printingId));
      return [...now, ...some.filter(({ printingId }) => !inside.has(printingId))].slice(0, MAX_CARDS);
    }),
    takeOut: (printingIds: readonly string[]) => {
      const out = new Set(printingIds);
      change((now) => now.filter(({ printingId }) => !out.has(printingId)));
    },
  };
}
