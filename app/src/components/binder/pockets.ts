// What the binder shows, as one list with the pockets of all its pages. An answer of the server has some of the pages: `pocketsOf` puts them in the list.
import type { z } from "zod";
import type { CardPocket as OfTheList } from "@/contracts/cards.ts";
import type { Pocket as OfACollection } from "@/contracts/collections.ts";
import type { HoldingId } from "@/contracts/values.ts";

/** Pockets of a page. */
export const POCKETS = 9;

type Kind<Name> = Extract<z.output<typeof OfACollection>, { kind: Name }>;
/** All the copies of one version. The card list has no `holdingId`. */
export type CardPocket = z.output<typeof OfTheList> & { kind: "card"; holdingId?: z.output<typeof HoldingId> | null };
/** The place of a card that the set of a collection still needs. With `mixed` the cards come from many expansions, where the number alone does not tell them apart. */
export type MissingPocket = Kind<"missing"> & { mixed?: boolean };
export type Pocket = CardPocket | MissingPocket | Kind<"hidden">;
/** By their place, from 0: nine for the first page, then the others. Null is an empty pocket, undefined one of a page that nobody has read yet. */
export type Pockets = readonly (Pocket | null | undefined)[];

/** The version that a pocket holds. It tells whether two pockets have the same card. */
export const versionOf = (pocket: Pocket | null | undefined) => (pocket?.kind === "card" ? pocket.version.variantId : null);

/** What a place past the end of the list holds: nothing. Only a page that nobody has read is undefined. */
export const pocketAt = <One,>(pockets: readonly (One | null | undefined)[], index: number) => (index < pockets.length ? pockets[index] : null);

/** Where the answer for the open pages starts, for `from` and with the eight pages of an answer. It has `page` (from 1), the one beside it and those that a turn brings. */
export const startFor = (page: number) => Math.max(0, Math.floor((page - 3) / 4)) * 4 + 1;

/** The pockets of the whole binder: null is an empty one, and undefined one of a page that the answer does not have. The last page can have fewer than nine. */
export function pocketsOf<From, One>({ pages, sheets }: { pages: number; sheets: readonly { page: number; pockets: readonly From[] }[] }, shown: (pocket: From) => One | null) {
  const all: (One | null | undefined)[] = Array.from({ length: pages * POCKETS }, () => undefined);
  for (const { page, pockets } of sheets) for (let i = 0; i < POCKETS; i++) all[(page - 1) * POCKETS + i] = i < pockets.length ? shown(pockets[i]!) : null;
  return trimmed(all);
}

/** Without the empty pockets after the last card. */
export function trimmed<One>(pockets: (One | null | undefined)[]) {
  while (pockets.length > 0 && pockets.at(-1) === null) pockets.pop();
  return pockets;
}

/** Pocket reached with a key, or null when the key does nothing. `step` is the number of pages on the screen. The answer can be out of the binder. */
export function neighbour(index: number, key: string, step: number): number | null {
  const row = Math.floor((index % POCKETS) / 3);
  const col = index % 3;
  // Past the outer column comes the same row of the next page.
  if (key === "ArrowRight") return col < 2 ? index + 1 : index + 7;
  if (key === "ArrowLeft") return col > 0 ? index - 1 : index - 7;
  if (key === "ArrowDown") return row < 2 ? index + 3 : index;
  if (key === "ArrowUp") return row > 0 ? index - 3 : index;
  if (key === "PageDown") return index + step * POCKETS;
  if (key === "PageUp") return index - step * POCKETS;
  return null;
}
