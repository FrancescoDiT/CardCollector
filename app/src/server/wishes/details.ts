// What a wish says about its copy, as the contracts send it, and how it is written (WU-50, steps 2 to 4).
import "server-only";
import type { z } from "zod";
import type { cardNotAccepted } from "@/contracts/errors.ts";
import type * as contracts from "@/contracts/wishes.ts";
import { askCollection } from "../collections/limits.ts";
import { sql, type Trx } from "../db.ts";
import { money } from "../sql/price.ts";

type Sent = z.output<typeof contracts.change.input>;
export type Details = { [Name in keyof Omit<Sent, "wishId">]-?: Exclude<Sent[Name], undefined> };
type Refuse = { (code: "notFound"): never; (code: "cardNotAccepted", details: z.input<typeof cardNotAccepted>): never };

/** Only the card is known. */
export const EMPTY: Omit<Details, "printingId"> = { variantId: null, lang: null, condition: null, limit: null, kind: null, paid: null, collectionId: null, note: null };

export const COLUMNS = sql`printing_id, variant_id, lang_code, condition_code, max_price, currency, kind, paid_price, paid_currency, collection_id, note`;
/** A row `n` with those columns. It has no row for a card without versions: nobody can own it, and no list could show the wish. */
export const rowOf = ({ printingId, variantId, lang, condition, limit, kind, paid, collectionId, note }: Details) => sql`(
  SELECT * FROM (VALUES (${printingId}::bigint, ${variantId}::bigint, ${lang}::text, ${condition}::text, ${limit?.amount}::numeric, ${limit?.currency}::char(3), ${kind}::text,
                         ${paid?.amount}::numeric, ${paid?.currency}::char(3), ${collectionId}::bigint, ${note}::text)) AS one_row (${COLUMNS})
   WHERE EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE v.printing_id = one_row.printing_id)) n`;

/** What is written in a wish now. Null when the person has no such wish. */
export async function detailsOf(trx: Trx, userId: string, wishId: string): Promise<Details | null> {
  const { rows: [now] } = await sql<Details>`
    SELECT printing_id::text AS "printingId", variant_id::text AS "variantId", lang_code AS lang, condition_code AS condition,
           CASE WHEN max_price IS NOT NULL THEN ${money(sql`max_price`, sql`currency`)} END AS "limit", kind,
           CASE WHEN paid_price IS NOT NULL THEN ${money(sql`paid_price`, sql`paid_currency`)} END AS paid, collection_id::text AS "collectionId", note
      FROM portfolio.wishlist_item WHERE wishlist_item_id = ${wishId} AND user_id = ${userId}`.execute(trx);
  return now ?? null;
}

/** The database does not check that the collection takes the card, so every writing asks first, after the lock. */
export async function mustTake(trx: Trx, owner: { userId: string }, collectionId: string, printingId: string, refuse: Refuse) {
  const answer = await askCollection(trx, owner, collectionId, printingId);
  if (!answer) return refuse("notFound");
  if (answer.refusal) refuse("cardNotAccepted", answer.refusal);
}

/** What was sent together with what was there. What says something about another card goes away. */
export async function changed(trx: Trx, owner: { userId: string }, now: Details, sent: Partial<Details>, refuse: Refuse): Promise<Details> {
  const next = { ...now, ...sent };
  if (sent.collectionId) await mustTake(trx, owner, sent.collectionId, next.printingId, refuse);
  if (next.printingId !== now.printingId) {
    next.variantId = sent.variantId ?? null;
    if (!sent.collectionId && next.collectionId) {
      const answer = await askCollection(trx, owner, next.collectionId, next.printingId);
      if (!answer || answer.refusal) next.collectionId = null;
    }
  }
  if (next.kind !== null && next.kind !== "purchase") next.paid = null;
  return next;
}
