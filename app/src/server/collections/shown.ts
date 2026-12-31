// The two ways to see a collection, the pages of its binder and its table, from one view of it (WU-47, steps 3 and 4).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/collections.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import type { Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import type { Subject } from "../subject.ts";
import { cardPockets, copiesRows, missingPlaces } from "./drawn.ts";
import type { Collection } from "./limits.ts";
import { layOut, ON_A_PAGE, pagesFor } from "./pages.ts";
import { hasWords, inOrder, type Place } from "./view.ts";

type BinderInput = Omit<z.output<typeof contracts.binder.input>, "collectionId">;
type TableInput = Omit<z.output<typeof contracts.copies.input>, "collectionId">;
type Pocket = z.input<typeof contracts.Pocket>;

/** Every pocket of the view, not drawn yet. */
type Asked = Pick<BinderInput, "game" | "search" | "order" | "missing">;
async function viewOf(q: Reader, owner: Subject, viewer: Looks, collection: Collection, { game, search, ...asked }: Asked, grey: boolean | null) {
  const missing = asked.missing && (collection.set !== null || collection.custom !== null);
  const order = missing ? "number" : (asked.order ?? (collection.custom ? "number" : "hand"));
  const seen = await inOrder(q, owner, viewer, collection, { order, search });
  return { ...seen, ...layOut(seen, { order, missing, custom: collection.custom !== null, game, searching: hasWords(search), grey }), chosen: { order, missing } };
}

/** Where the first of some copies is, in a list of records. Null when it is not there. */
function placeOf(find: readonly string[], records: (readonly string[])[]): number | null {
  const wanted = new Set(find);
  const at = wanted.size > 0 ? records.findIndex((ids) => ids.some((id) => wanted.has(id))) : -1;
  return at < 0 ? null : at;
}

export async function binderPages(
  q: Reader, owner: Subject, viewer: Looks, collection: Collection, { find, from, pages: wanted, grey: showing, ...asked }: BinderInput,
): Promise<z.input<typeof contracts.binder.output>> {
  const { slots, total, movable, grey, chosen, cards, pockets } = await viewOf(q, owner, viewer, collection, asked, showing);
  const pages = pagesFor(slots.length, movable);
  const at = placeOf(find, slots.map((slot) => (slot.kind === "card" ? slot.card.kinds : [])));
  const found = at === null ? null : { page: Math.floor(at / ON_A_PAGE) + 1, pocket: (at % ON_A_PAGE) + 1 };
  // The page before the card, so the one beside it is there too
  const first = found ? Math.max(1, found.page - 1) : from;
  const open = Array.from({ length: wanted }, (_, i) => first + i).filter((page) => page <= pages);

  const seen = slots.slice((first - 1) * ON_A_PAGE, (first - 1 + wanted) * ON_A_PAGE);
  const drawn = await cardPockets(q, owner, viewer, collection.id, seen.flatMap((slot) => (slot.kind === "card" ? slot.card : [])));
  const places = await missingPlaces(q, owner, viewer, seen.flatMap((slot) => (slot.kind === "missing" ? slot.place : [])));
  const draw = (at: number): Pocket => {
    const slot = slots[at] ?? { kind: "empty" };
    if (slot.kind === "card") return drawn.get(slot.card)!;
    if (slot.kind !== "missing") return slot;
    const { lowest: _, ...place } = places.get(slot.place)!;
    return place;
  };
  return {
    ...chosen, pages, total, found, movable, grey, arranged: cards.some(({ v, turn }) => pockets.get(v) !== turn),
    sheets: open.map((page) => ({ page, pockets: Array.from({ length: ON_A_PAGE }, (_, i) => draw((page - 1) * ON_A_PAGE + i)) })),
  };
}

/** The table has no pockets: a row for each kind of copy, those of one version together, and one for each missing card. */
export async function tableRows(q: Reader, owner: Subject, viewer: Looks, collection: Collection, { find, page: asked, ...view }: TableInput): Promise<z.input<typeof contracts.copies.output>> {
  const { slots, chosen } = await viewOf(q, owner, viewer, collection, view, false);
  const rows = slots.flatMap((slot): { holding?: string; place?: Place }[] =>
    slot.kind === "card" ? slot.card.kinds.map((holding) => ({ holding })) : slot.kind === "missing" ? [{ place: slot.place }] : []);
  const at = placeOf(find, rows.map(({ holding }) => (holding ? [holding] : [])));
  const page = at === null ? asked : Math.floor(at / PAGE_SIZE) + 1;
  const open = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const drawn = await copiesRows(q, owner, viewer, collection.id, open.flatMap(({ holding }) => holding ?? []));
  const places = await missingPlaces(q, owner, viewer, open.flatMap(({ place }) => place ?? []));
  return {
    ...chosen, items: open.map(({ holding, place }) => (holding ? drawn.get(holding)! : places.get(place!)!)),
    page, pages: Math.max(1, Math.ceil(rows.length / PAGE_SIZE)), total: rows.length,
    found: at === null ? null : at % PAGE_SIZE,
  };
}
