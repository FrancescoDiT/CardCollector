// What the form of "I got it" starts from (WU-50, step 6). The form itself is of the domain copies.
import "server-only";
import type { z } from "zod";
import type { wishForm } from "@/contracts/copies.ts";
import { db, sql } from "../db.ts";
import type { Viewer } from "../session.ts";
import { amount, money } from "../sql/price.ts";
import type { Subject } from "../subject.ts";
import { cardOf, itsCollection, wished } from "./wished.ts";

type Form = z.input<typeof wishForm.output>;
export type WishStart = Pick<Form, "start" | "limit"> & { printingId: string };

/** What the wish does not say comes from the settings. The price is the one that was paid, never the limit. Null when the person has no such wish. */
export async function wishStart(owner: Subject, viewer: Viewer, wishId: string): Promise<WishStart | null> {
  const { defaultCardLang, defaultCondition } = viewer.settings;
  const { rows: [found] } = await sql<Form["start"] & Pick<WishStart, "printingId" | "limit">>`
    WITH ${wished(owner, cardOf(owner, wishId))}
    SELECT w.printing_id::text AS "printingId", w.shown::text AS "variantId", coalesce(w.lang_code, ${defaultCardLang}) AS lang, coalesce(w.condition_code, ${defaultCondition}) AS condition,
           coalesce(w.kind, CASE WHEN w.paid_price IS NOT NULL THEN 'purchase' END) AS kind, CASE WHEN w.paid_price IS NOT NULL THEN ${money(sql`w.paid_price`, sql`w.paid_currency`)} END AS price,
           k.collection_id::text AS "collectionId", w.note, ${amount(viewer, sql`w.max_price`, undefined, sql`w.currency`)} AS "limit"
      FROM wished w JOIN catalog.printing p USING (printing_id) LEFT JOIN ${itsCollection} WHERE w.wishlist_item_id = ${wishId}`.execute(db);
  if (!found) return null;
  const { printingId, limit, ...start } = found;
  return { printingId, start, limit };
}
