// How wishes come and go, also for the other domains: many at once, the undo of an addition, the wish that becomes a copy (WU-50, steps 3, 5 and 6).
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type { UndoNote, undoRefused } from "@/contracts/changes.ts";
import { missing } from "../collections/taken-back.ts";
import { sql, type Reader, type Trx } from "../db.ts";
import type { Subject } from "../subject.ts";

type Refuse = (code: "undoRefused", details: z.input<typeof undoRefused>) => never;
/** A row of `portfolio.wishlist_item`, made by `to_jsonb`. Only PostgreSQL reads it again, so its moments keep their microseconds. */
export type WishRow = { wishlist_item_id: number; collection_id: number | null } & Record<string, unknown>;

export type Wished = { wishId: string; printingId: string; variantId: string | null };

/** The wishes for some cards, the newest first. `cards` is a query with their `printing_id`. */
export async function wishesOf(q: Reader, { userId }: Subject, cards: RawBuilder<unknown>): Promise<Wished[]> {
  const { rows } = await sql<Wished>`
    SELECT w.wishlist_item_id::text AS "wishId", w.printing_id::text AS "printingId", w.variant_id::text AS "variantId" FROM portfolio.wishlist_item w
     WHERE w.user_id = ${userId} AND w.printing_id IN (${cards}) ORDER BY w.added_at DESC, w.wishlist_item_id`.execute(q);
  return rows;
}

// ---------- additions ----------

/**
 * One wish for each card, in the order given, all for one collection or for none. Null is any version. The caller has already asked whether the collection takes them, and
 * keeps the ids in `before.wished`, where the undo of a removal looks for them. Each card has a moment of its own, or "one more" of it would go after the last one.
 */
export async function addMany(trx: Trx, userId: string, cards: readonly { printingId: string; variantId: string | null }[], collectionId: string | null): Promise<string[]> {
  if (cards.length === 0) return [];
  const { rows } = await sql<{ id: string }>`
    INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id, collection_id, added_at)
    SELECT ${userId}, n.printing_id, n.variant_id, ${collectionId}, now() - (n.i - 1) * interval '1 microsecond'
      FROM unnest(${cards.map(({ printingId }) => printingId)}::bigint[], ${cards.map(({ variantId }) => variantId)}::bigint[]) WITH ORDINALITY AS n (printing_id, variant_id, i)
     ORDER BY n.i RETURNING wishlist_item_id::text AS id`.execute(trx);
  return rows.map(({ id }) => id);
}

/** The undo of every addition: the wishes that are still there go away. One that has become a copy meanwhile stays a copy. */
export async function removeAdded(trx: Trx, userId: string, ids: readonly string[], refuse: Refuse) {
  const { numAffectedRows } = await sql`DELETE FROM portfolio.wishlist_item WHERE user_id = ${userId} AND wishlist_item_id = ANY (${ids}::bigint[])`.execute(trx);
  if (!numAffectedRows) refuse("undoRefused", missing);
}

// ---------- removals ----------

/**
 * "I got it": the wish goes away for a copy of this version. It is the first statement after the lock. Null when it is not there any more, or is for another card by now:
 * then nothing has to be added.
 */
export async function takeWish(trx: Trx, userId: string, wishId: string, variantId: string): Promise<WishRow | null> {
  const { rows: [gone] } = await sql<{ row: WishRow }>`
    DELETE FROM portfolio.wishlist_item w USING catalog.printing_variant v
     WHERE w.wishlist_item_id = ${wishId} AND w.user_id = ${userId} AND v.variant_id = ${variantId} AND v.printing_id = w.printing_id
    RETURNING to_jsonb(w) AS row`.execute(trx);
  return gone?.row ?? null;
}

/**
 * The undo of a removal: the wishes come back with their ids and in their place, unless their addition was taken back since. A collection that is gone leaves its field empty,
 * and the person is told.
 */
export async function putBackWishes(trx: Trx, userId: string, rows: readonly WishRow[], note: (note: z.input<typeof UndoNote>) => void) {
  const { rows: back } = await sql<{ id: string; collection: string | null }>`
    INSERT INTO portfolio.wishlist_item OVERRIDING SYSTEM VALUE
    SELECT b.* FROM jsonb_populate_recordset(NULL::portfolio.wishlist_item, ${JSON.stringify(rows)}::jsonb) r
      LEFT JOIN portfolio.collection k ON k.collection_id = r.collection_id AND k.user_id = ${userId}
      CROSS JOIN LATERAL jsonb_populate_record(r, jsonb_build_object('collection_id', k.collection_id)) b
     WHERE r.wishlist_item_id::text NOT IN (
           SELECT jsonb_array_elements_text(c.before -> 'wished') FROM portfolio.change c WHERE c.user_id = ${userId} AND c.undone_at IS NOT NULL AND c.before ? 'wished')
    RETURNING wishlist_item_id::text AS id, collection_id::text AS collection`.execute(trx);
  const without = new Set(back.filter(({ collection }) => collection === null).map(({ id }) => id));
  if (rows.some((row) => row.collection_id !== null && without.has(String(row.wishlist_item_id)))) note({ kind: "collectionMissing" });
}

const cardGone = ({ refuse }: { refuse: Refuse }) => refuse("undoRefused", missing);
/** For `explainUndo` of who calls `putBackWishes`: an import has joined the card with another one since, or has deleted an invented version. */
export const CARD_GONE = { wishlist_item_printing_id_fkey: cardGone, wishlist_item_variant_id_printing_id_fkey: cardGone };
