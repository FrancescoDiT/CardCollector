// The pockets of a whole binder, from what is in the collection. No database here: the rules of WU-47, step 3, and nothing else.
import "server-only";
import type { Scope } from "../catalogue/find.ts";
import { emptyPlaces, type Card, type inOrder, type Order, type Place } from "./view.ts";

export const ON_A_PAGE = 9;

export type Slot = { kind: "empty" } | { kind: "hidden"; game: Card["game"] } | { kind: "card"; card: Card } | { kind: "missing"; place: Place };
type Seen = Awaited<ReturnType<typeof inOrder>>;
type View = {
  order: Order;
  /** With the places of the missing cards. */
  missing: boolean;
  custom: boolean;
  game: Scope;
  /** There are words to look for. */
  searching: boolean;
  /** What the screen shows now. Null when it has just been opened. */
  grey: boolean | null;
};

const cardSlot = (card: Card): Slot => ({ kind: "card", card });
const isFull = (slot: Slot) => slot.kind === "card" || slot.kind === "missing";

/** Pages of a binder with this last pocket. A full last page has an empty one after it when the cards can be moved. */
export const pagesFor = (last: number, movable: boolean) => Math.max(1, Math.ceil(last / ON_A_PAGE) + (movable && last > 0 && last % ON_A_PAGE === 0 ? 1 : 0));

/** By hand: the pockets as they are, with the empty ones. */
function byHand({ cards, pockets }: Seen, game: Scope, asked: boolean | null) {
  // In the order of arrival nobody has chosen the pockets, so the cards of the other games do not keep theirs. The screen says what it is showing, or a card
  // that leaves could change the answer and move the others.
  const grey = game !== null && (asked ?? cards.some((card, i) => i > 0 && card.turn < cards[i - 1]!.turn));
  const slots: Slot[] = Array.from({ length: pockets.get(cards.at(-1)?.v ?? "") ?? 0 }, () => ({ kind: "empty" }));
  for (const card of cards) slots[pockets.get(card.v)! - 1] = game === null || card.game === game ? cardSlot(card) : { kind: "hidden", game: card.game };
  const left = grey ? slots : slots.filter(({ kind }) => kind !== "hidden");
  while (left.at(-1)?.kind === "empty") left.pop();
  return { slots: left, grey, movable: game === null || cards.every((card) => card.game === game) };
}

/** Every pocket of the binder as somebody is looking at it, from the first page. `total` counts the cards and the places. */
export function layOut(seen: Seen, { order, missing, custom, game, searching, grey }: View): { slots: Slot[]; total: number; grey: boolean; movable: boolean } {
  const counted = (rest: { slots: Slot[]; grey: boolean; movable: boolean }) => ({ ...rest, total: rest.slots.filter(isFull).length });
  if (order === "hand" && !searching) return counted(byHand(seen, game, grey));
  const shown = ({ game: of, found }: Card | Place) => found && (game === null || of === game);
  // Every other view is one line of cards, without empty pockets
  if (!missing || !seen.placed) return counted({ slots: seen.cards.filter(shown).map(cardSlot), grey: false, movable: false });

  // A place without a card goes before the first card with a later position
  const rows = [
    ...seen.placed.filter(({ card }) => shown(card)).map(({ card, at }) => ({ at, slot: cardSlot(card) })),
    ...emptyPlaces(seen.places, seen.cards, game).filter(({ found }) => found).map((place) => ({ at: place.position, slot: { kind: "missing", place } as Slot })),
  ];
  // Who makes a custom set decides the pocket of each card, so the places of the other games keep theirs
  const others = custom && game !== null && !searching;
  if (others) rows.push(...seen.places.filter((place) => place.game !== game).map((place) => ({ at: place.position, slot: { kind: "hidden", game: place.game } as Slot })));
  return counted({ slots: rows.sort((a, b) => (a.at === b.at ? 0 : a.at - b.at)).map(({ slot }) => slot), grey: others, movable: false });
}
