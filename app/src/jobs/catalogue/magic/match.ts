// Which saved printing is each one of the file (WU-08, step 7), decided for the whole file before anything is written.
import { LANGUAGES, type Place } from "./file.ts";

export type SavedPrinting = { printingId: string; setId: string; number: string; cardId: string; /** In English. */ name: string };
export type Saved = {
  printings: SavedPrinting[];
  /** The printing of each id of Scryfall. */
  refs: ReadonlyMap<string, string>;
  /** The card of each oracle_id. */
  cards: ReadonlyMap<string, string>;
};
/** `found` has no line for a new printing. `inTheWay` are the printings at a number that now belongs to another one. */
export type Matched = { found: Map<Place, string>; inTheWay: string[] };

export const rowOf = ({ en, it }: Place) => (en ?? it)!;
const at = ({ setId, number }: { setId: string; number: string }) => `${setId} ${number}`;

export function match(places: Place[], { printings, refs, cards }: Saved): Matched {
  const found = new Map<Place, string>();
  const taken = new Set<string>();
  const take = (place: Place, printingId: string | undefined) => {
    if (printingId === undefined || found.has(place) || taken.has(printingId)) return;
    found.set(place, printingId);
    taken.add(printingId);
  };
  // The id first, because a set and a number can change. All the English ones, then the Italian ones.
  for (const lang of LANGUAGES) for (const place of places) take(place, refs.get(place[lang]?.id ?? ""));

  // A withdrawn number can come back with a new id. It is the same printing only with the same card, because Scryfall gives the number of a removed card to another one.
  const byNumber = Map.groupBy(printings, at);
  for (const place of places) {
    if (LANGUAGES.some((lang) => refs.has(place[lang]?.id ?? ""))) continue;
    const { oracle, name } = rowOf(place);
    take(place, byNumber.get(at(place))?.find((saved) => !taken.has(saved.printingId) && (saved.cardId === cards.get(oracle) || saved.name === name))?.printingId);
  }

  const inTheWay = places.flatMap((place) => (byNumber.get(at(place)) ?? []).map(({ printingId }) => printingId).filter((id) => id !== found.get(place)));
  return { found, inTheWay };
}
