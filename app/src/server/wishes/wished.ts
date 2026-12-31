// The wishes of a person with what each copy would cost today (WU-50, step 1). The list, the totals, the window of one wish and "I got it" read the same rows.
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type * as contracts from "@/contracts/wishes.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, priceOf, total, typedAmount } from "../sql/price.ts";
import { printingBrief, toGet } from "../sql/printing.ts";
import { takes } from "../sql/takes.ts";
import { versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type Sql = RawBuilder<unknown>;
type Wish = z.input<typeof contracts.Wish>;

/** The newest first. The ones added together have the same moment, and stay in the order of their ids. */
const newest = sql`w.added_at DESC, w.wishlist_item_id`;

/** The version whose price counts for a wish, a row `w`: the one that it asks for, or the cheapest. `versions` is how many the card has. It goes after LATERAL. */
export const versionShown = (owner: Subject) => sql`(
  SELECT v.variant_id, pr.eur, count(*) OVER () AS versions
    FROM catalog.printing_variant v LEFT JOIN LATERAL ${priceOf(owner, sql`v.variant_id`)} pr ON true
   WHERE v.printing_id = w.printing_id
   ORDER BY (v.variant_id = w.variant_id) DESC NULLS LAST, pr.eur NULLS LAST, v.variant_id LIMIT 1)`;

/**
 * The part `wished` of a query: the wishes `w` for some cards `p`, with the price of today in `eur`. `closeness` is that price as a part of the limit.
 * The wishes for one card are numbered here, so the condition must never leave out only some of them.
 */
export const wished = (owner: Subject, cards: Sql) => sql`wished AS MATERIALIZED (
  SELECT w.*, t.variant_id AS shown, t.eur, t.versions, row_number() OVER same AS copy, count(*) OVER (PARTITION BY w.printing_id) AS copies,
         round(market.convert(t.eur, 'EUR', w.currency, current_date), 2) <= w.max_price AS within,
         t.eur / nullif(market.convert(w.max_price, w.currency, 'EUR', current_date), 0) AS closeness
    FROM portfolio.wishlist_item w JOIN catalog.printing p USING (printing_id)
   CROSS JOIN LATERAL ${versionShown(owner)} t
   WHERE w.user_id = ${owner.userId} AND ${cards}
  WINDOW same AS (PARTITION BY w.printing_id ORDER BY ${newest}))`;

/** The card of one wish, for `wished`. The wish of somebody else is no card at all. */
export const cardOf = ({ userId }: Subject, wishId: string) =>
  sql`w.printing_id = (SELECT asked.printing_id FROM portfolio.wishlist_item asked WHERE asked.wishlist_item_id = ${wishId} AND asked.user_id = ${userId})`;

/** The collection of a wish, a row `k`, only while it takes the card. */
export const itsCollection = sql`portfolio.collection k ON k.collection_id = w.collection_id AND k.user_id = w.user_id AND ${takes("k", "p")}`;

/** The shape `Wish` of the contracts. */
const columns = ({ userId }: Subject, viewer: Looks) => sql`
  w.wishlist_item_id::text AS "wishId", ${printingBrief(viewer, "p", toGet(sql`w.lang_code`))} AS printing, w.copy::int AS copy, w.copies::int AS copies, w.variant_id::text AS "variantId",
  jsonb_build_object('variantId', w.shown::text, 'version', CASE WHEN w.versions > 1 THEN ${versionBrief("v")} END, 'price', ${amount(viewer, sql`w.eur`)}) AS shown,
  w.lang_code AS lang, w.condition_code AS condition, ${typedAmount(viewer, sql`w.max_price`, sql`w.currency`)} AS "limit",
  w.within IS TRUE AS within, CASE WHEN NOT w.within THEN (w.closeness - 1)::float8 END AS over,
  w.kind, ${typedAmount(viewer, sql`w.paid_price`, sql`w.paid_currency`)} AS paid,
  CASE WHEN k.collection_id IS NOT NULL THEN jsonb_build_object('collectionId', k.collection_id::text, 'name', k.name, 'hue', coalesce(k.hue, 10)) END AS collection, w.note,
  (SELECT coalesce(sum(h.quantity), 0)::int FROM portfolio.holding h
    WHERE h.user_id = ${userId} AND h.variant_id = ANY (ARRAY(SELECT o.variant_id FROM catalog.printing_variant o WHERE o.printing_id = w.printing_id))) AS owned`;
const itsCard = sql`LEFT JOIN catalog.printing p USING (printing_id) LEFT JOIN catalog.printing_variant v ON v.variant_id = w.shown LEFT JOIN ${itsCollection}`;

type Asked = { game: Scope; order: z.output<typeof contracts.WishOrder>; printingId: string | null; page: number };

/** A page of the wishlist. Names, pictures and collections are read only for its rows. */
export async function wishesPage(owner: Subject, viewer: Looks, { game, order, printingId, page }: Asked) {
  const cards = sql`${await ofGame(game)} AND (${printingId}::bigint IS NULL OR w.printing_id = ${printingId})`;
  const by = {
    added: sql``, limit: sql`w.closeness NULLS LAST, `, price: sql`w.eur NULLS LAST, `,
    name: sql`(SELECT ${viewer.language === "it" ? sql`s.order_it` : sql`s.order_en`} FROM catalog.printing_search s WHERE s.printing_id = w.printing_id) NULLS LAST, `,
  }[order];
  const { rows } = await sql<Wish & { total: number }>`
    WITH ${wished(owner, cards)},
    page AS (SELECT w.*, row_number() OVER (ORDER BY ${by}${newest}) AS at FROM wished w ORDER BY at LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE})
    SELECT t.total, ${columns(owner, viewer)} FROM (SELECT count(*)::int AS total FROM wished) t LEFT JOIN page w ON true ${itsCard} ORDER BY w.at`.execute(db);
  const { total } = rows[0]!;
  const items = rows.flatMap(({ total: _, ...wish }): Wish[] => (wish.wishId === null ? [] : [wish]));
  return { items, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total };
}

/** One wish, with its number among the ones for the same card. Null when the person has no such wish. */
export async function oneWish(owner: Subject, viewer: Looks, wishId: string): Promise<Wish | null> {
  const { rows: [wish] } = await sql<Wish>`
    WITH ${wished(owner, cardOf(owner, wishId))} SELECT ${columns(owner, viewer)} FROM wished w ${itsCard} WHERE w.wishlist_item_id = ${wishId}`.execute(db);
  return wish ?? null;
}

/** What the wishes cost today, all of them and the ones within their limit. */
export async function wishTotals(owner: Subject, viewer: Looks, game: Scope) {
  const cost = total(viewer, sql`1`, sql`w.eur`);
  const { rows: [totals] } = await sql<z.input<typeof contracts.totals.output>>`
    WITH ${wished(owner, await ofGame(game))} SELECT (SELECT ${cost} FROM wished w) AS "all", (SELECT ${cost} FROM wished w WHERE w.within) AS within`.execute(db);
  return totals!;
}
