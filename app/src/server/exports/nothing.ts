import "server-only";
import { sql, type Reader } from "../db.ts";
import type { Subject } from "../subject.ts";

/** Whether nothing was ever recorded, so there is nothing to export: the account page and the page of the files ask it. A kind of copy that an undo has left empty is nothing. */
export async function hasNothing(q: Reader, { userId }: Subject): Promise<boolean> {
  const { rows: [row] } = await sql<{ nothing: boolean }>`
    SELECT NOT (EXISTS (SELECT 1 FROM portfolio.holding JOIN portfolio.movement USING (holding_id) WHERE user_id = ${userId})
             OR EXISTS (SELECT 1 FROM portfolio.collection WHERE user_id = ${userId})
             OR EXISTS (SELECT 1 FROM portfolio.custom_set WHERE user_id = ${userId})
             OR EXISTS (SELECT 1 FROM portfolio.wishlist_item WHERE user_id = ${userId})
             OR EXISTS (SELECT 1 FROM portfolio.place WHERE user_id = ${userId})
             OR EXISTS (SELECT 1 FROM portfolio.price_alert WHERE user_id = ${userId})
             OR EXISTS (SELECT 1 FROM portfolio.saved_filter WHERE user_id = ${userId})) AS nothing`.execute(q);
  return row!.nothing;
}
