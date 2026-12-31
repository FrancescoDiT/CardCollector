// The pockets that somebody chooses: a card in another pocket, a whole order, and the order that stays when a custom set goes away (WU-47, step 8).
import "server-only";
import type { z } from "zod";
import type { PocketAt } from "@/contracts/collections.ts";
import { sql, type Trx } from "../db.ts";
import type { Viewer } from "../session.ts";
import { givePockets } from "../sql/pockets.ts";
import { self } from "../subject.ts";
import type { Collection } from "./limits.ts";
import { changedPockets, positions, type PocketMove } from "./moves.ts";
import { ON_A_PAGE, pagesFor } from "./pages.ts";
import { inOrder, type Order } from "./view.ts";

type At = z.output<typeof PocketAt>;
const pocketOf = ({ page, pocket }: At) => (page - 1) * ON_A_PAGE + pocket;

/** Writes the order that is on the screen, every version one after the other. Only the rows that change are deleted and inserted. Gives what to save, with all the versions. */
export async function keepThisOrder(trx: Trx, viewer: Viewer, collection: Collection, order: Order): Promise<PocketMove[]> {
  const { cards, pockets: was } = await inOrder(trx, self(viewer), viewer, collection, { order });
  const now = new Map(cards.map(({ v }, i) => [v, i + 1]));
  const move = [...now].filter(([v, pos]) => was.get(v) !== pos).map(([v, pos]) => ({ v, page: Math.floor((pos - 1) / ON_A_PAGE) + 1, pocket: ((pos - 1) % ON_A_PAGE) + 1 }));
  if (move.length > 0) await sql`DELETE FROM portfolio.binder_pocket WHERE collection_id = ${collection.id} AND variant_id = ANY (${move.map(({ v }) => v)}::bigint[])`.execute(trx);
  if (move.length > 0) await sql`INSERT INTO portfolio.binder_pocket (collection_id, page, pocket, variant_id)
    SELECT ${collection.id}, x.page, x.pocket, x.v FROM jsonb_to_recordset(${JSON.stringify(move)}::jsonb) AS x (v bigint, page int, pocket int)`.execute(trx);
  return changedPockets(was, now, true);
}

/**
 * Before a collection loses its custom set, because another one or none is chosen or because the set is deleted (WU-48, step 7): what is on its pages without the missing
 * cards becomes the order of its pockets. The set has to be still there, because the order is the one of its list. Gives what to save in `pockets`.
 */
export const keepSetOrder = (trx: Trx, viewer: Viewer, collection: Collection) => keepThisOrder(trx, viewer, collection, "number");

/** Every card in the pocket of its turn of arrival. Gives what to save, with all the versions. */
export async function backToArrival(trx: Trx, collection: string): Promise<PocketMove[]> {
  const was = await positions(trx, collection);
  await sql`DELETE FROM portfolio.binder_pocket WHERE collection_id = ${collection}`.execute(trx);
  await givePockets(trx, collection);
  return changedPockets(was, await positions(trx, collection), true);
}

/** Moves one card, and the one that is in the other pocket takes its place. Null when the pockets do not have what the screen shows any more, and then nothing has moved. */
export async function moveOne(trx: Trx, collection: string, { card, from, to, other }: { card: string; from: At; to: At; other: string | null }): Promise<PocketMove[] | null> {
  const { rows: [{ last } = { last: 0 }] } = await sql<{ last: number }>`
    SELECT coalesce(max((page - 1) * 9 + pocket), 0) AS last FROM portfolio.binder_pocket WHERE collection_id = ${collection}`.execute(trx);
  if (to.page > pagesFor(last, true) + 1) return null;
  const { numAffectedRows } = await (other === null
    ? sql`UPDATE portfolio.binder_pocket SET page = ${to.page}, pocket = ${to.pocket}
           WHERE collection_id = ${collection} AND page = ${from.page} AND pocket = ${from.pocket} AND variant_id = ${card}`
    : sql`UPDATE portfolio.binder_pocket SET variant_id = CASE variant_id WHEN ${card} THEN ${other}::bigint ELSE ${card} END
           WHERE collection_id = ${collection} AND (page, pocket, variant_id) IN ((${from.page}, ${from.pocket}, ${card}), (${to.page}, ${to.pocket}, ${other}))`).execute(trx);
  if (Number(numAffectedRows) !== (other === null ? 1 : 2)) return null;
  return [{ v: card, was: pocketOf(from), now: pocketOf(to) }, ...(other === null ? [] : [{ v: other, was: pocketOf(to), now: pocketOf(from) }])];
}
