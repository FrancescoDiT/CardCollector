// Which saved card is the one of the answer. `catalog.card` has no key of its own, and the source changes its ids: some cards have even exchanged theirs.
import { padded } from "./names.ts";
import type { ItalianCard, SourceCard } from "./ygoprodeck.ts";

export type SavedCard = { cardId: string; name: string; konamiId: number | null; images: number[] };
export type Saved = { cards: readonly SavedCard[]; /** The card of each padded id. */ refs: ReadonlyMap<string, string> };

const isSameName = (one: string, other: string | undefined) => one.toLowerCase() === other?.toLowerCase();

function finders({ cards, refs }: Saved) {
  const by = <Key>(keys: (card: SavedCard) => Iterable<Key>) => {
    const found = new Map<Key, SavedCard[]>();
    for (const card of cards) for (const key of keys(card)) found.set(key, [...(found.get(key) ?? []), card]);
    return (key: Key) => found.get(key) ?? [];
  };
  const byId = by(({ cardId }) => [cardId]);
  const byName = by(({ name }) => [name.toLowerCase()]);
  return {
    byKonami: by(({ konamiId }) => (konamiId === null ? [] : [konamiId])),
    byName: (name: string | undefined) => byName(name?.toLowerCase() ?? ""),
    byImage: by(({ images }) => images),
    byRef: (id: number | undefined) => (id === undefined ? [] : byId(refs.get(padded(id)) ?? "")),
  };
}

/** Tries each way for all of them before the next way, and gives a saved card only once. One card at a time, a new card could take the one of another. */
function pair<One>(ones: readonly One[], cards: readonly SavedCard[], ways: ((one: One) => SavedCard[])[]): Map<One, string> {
  const free = new Set(cards);
  const found = new Map<One, string>();
  for (const way of ways) {
    for (const one of ones) {
      const mine = found.has(one) ? undefined : way(one).find((card) => free.has(card));
      if (!mine) continue;
      free.delete(mine);
      found.set(one, mine.cardId);
    }
  }
  return found;
}

const konamiOf = (card: SourceCard) => card.misc_info?.[0]?.konami_id ?? null;

export function findCards(answer: readonly SourceCard[], saved: Saved): Map<SourceCard, string> {
  const { byKonami, byName, byImage, byRef } = finders(saved);
  const canBe = (card: SourceCard) => ({ konamiId }: SavedCard) => konamiId === null || konamiOf(card) === null || konamiId === konamiOf(card);
  return pair(answer, saved.cards, [
    (card) => byKonami(konamiOf(card) ?? Number.NaN),
    (card) => byRef(card.misc_info?.[0]?.beta_id), // the id that it had before it was out
    (card) => byName(card.name),
    (card) => byRef(card.id).filter(canBe(card)),
    (card) => byImage(card.id).filter(canBe(card)),
  ]);
}

/** The id of an Italian card can be the one of another picture, and counts only with the right English name. */
export function findItalian(answer: readonly ItalianCard[], saved: Saved): Map<ItalianCard, string> {
  const { byName, byImage, byRef } = finders(saved);
  return pair(answer, saved.cards, [
    (card) => byRef(card.id).filter(({ name }) => isSameName(name, card.name_en)),
    (card) => byName(card.name_en),
    (card) => byImage(card.id),
  ]);
}
