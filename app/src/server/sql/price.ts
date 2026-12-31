// The rules of a price, written once, so two pages never show two amounts for the same copy. Everything is in euro until the last step.
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type { Money, Total, TypedAmount } from "@/contracts/values.ts";
import { sql } from "../db.ts";
import type { Looks } from "../session.ts";
import type { Subject } from "../subject.ts";

/** A piece of the query around, for example sql`h.variant_id`. */
type Sql = RawBuilder<unknown>;

const TODAY: Sql = sql`current_date`;
/** Where nobody has chosen a language and a condition, only the prices for all of them count. */
const NOT_CHOSEN: Sql = sql`NULL`;

/** `market.convert` for each row would double the time of a list, and almost every price is already in euro. */
const inEuro = (day: Sql) => sql`CASE price_row.currency WHEN 'EUR' THEN price_row.reference_price ELSE market.convert(price_row.reference_price, price_row.currency, 'EUR', ${day}) END`;

const fits = (variant: Sql, lang: Sql, condition: Sql) => sql`price_row.variant_id = ${variant}
     AND (price_row.lang_code IS NULL OR price_row.lang_code = ${lang}) AND (price_row.condition_code IS NULL OR price_row.condition_code = ${condition})`;

/** The source that the owner prefers, when it has a price. Then the newest one, then the most precise. It is the order of `portfolio.snapshot_value`, so the list and the chart agree. */
const best = ({ priceSourceId }: Subject) => sql`(price_row.source_id = ${priceSourceId}::smallint) DESC NULLS LAST, price_row.captured_on DESC,
     price_row.lang_code NULLS LAST, price_row.condition_code NULLS LAST, price_row.source_id, price_row.currency`;

/** The price of today, in `eur`, and its `day`. It goes after LEFT JOIN LATERAL, with ON true. No row means no price, and is never zero. */
export const priceOf = (owner: Subject, variant: Sql, lang = NOT_CHOSEN, condition = NOT_CHOSEN) => sql`(
  SELECT ${inEuro(TODAY)} AS eur, price_row.captured_on AS day FROM market.price_current price_row
   WHERE ${fits(variant, lang, condition)} AND price_row.captured_on > current_date - 60
   ORDER BY ${best(owner)} LIMIT 1)`;

/**
 * The price on the evening of a past day, with its `day`, from the versions that somebody owned. Both are null without a price.
 * The row of that very day is looked for first, and the 59 days before only when it is missing: the answer is the same in a third of the time.
 */
export function priceOn(owner: Subject, day: Sql, variant: Sql, lang = NOT_CHOSEN, condition = NOT_CHOSEN) {
  const row = (days: Sql) => sql`(
    SELECT ${inEuro(day)} AS eur, price_row.captured_on AS day FROM market.price_history price_row
     WHERE ${days} AND ${fits(variant, lang, condition)}
     ORDER BY ${best(owner)} LIMIT 1)`;
  const { priceSourceId } = owner;
  return sql`(
  SELECT coalesce(that_day.eur, earlier.eur) AS eur, CASE WHEN that_day.eur IS NULL THEN CASE WHEN earlier.eur IS NOT NULL THEN earlier.day END ELSE that_day.day END AS day
    FROM (SELECT) one_row
    LEFT JOIN LATERAL ${row(sql`price_row.captured_on = ${day} AND (${priceSourceId}::smallint IS NULL OR price_row.source_id = ${priceSourceId}::smallint)`)} that_day ON true
    LEFT JOIN LATERAL ${row(sql`that_day.eur IS NULL AND price_row.captured_on <= ${day} AND price_row.captured_on > ${day} - 60`)} earlier ON true)`;
}

/** The first price after a day without one, up to `end`, with its day. In euro with the rate of that day. No row when there is none. */
export const firstAfter = (owner: Subject, day: Sql, end: Sql, variant: Sql, lang: Sql, condition: Sql) => sql`(
  SELECT ${inEuro(sql`price_row.captured_on`)} AS eur, price_row.captured_on AS day FROM market.price_history price_row
   WHERE price_row.captured_on > ${day} AND price_row.captured_on <= ${end} AND ${fits(variant, lang, condition)}
   ORDER BY price_row.captured_on, ${best(owner)} LIMIT 1)`;

/**
 * The last price of a version that has none any more at `end`, and in `day` the last evening on which it was good, 59 days later. The euro have the rate of that evening:
 * with the one of the price the two parts of a change did not add up. It looks at the prices that were still good after `base`.
 */
export const lastBefore = (owner: Subject, base: Sql, end: Sql, variant: Sql, lang: Sql, condition: Sql) => sql`(
  SELECT ${inEuro(sql`price_row.captured_on + 59`)} AS eur, price_row.captured_on + 59 AS day FROM market.price_history price_row
   WHERE price_row.captured_on <= ${end} AND price_row.captured_on > ${base} - 60 AND ${fits(variant, lang, condition)}
   ORDER BY price_row.captured_on DESC, ${best(owner)} LIMIT 1)`;

const converted = ({ currency }: Looks, value: Sql, day: Sql, from: Sql) => sql`market.convert(${value}, ${from}, ${currency}, ${day})`;
const EURO: Sql = sql`'EUR'`;

/** An amount for the screen, in the currency of who looks. Null stays null, and an amount without a rate of exchange becomes null. A past day has its own rate. */
export const amount = (viewer: Looks, value: Sql, day = TODAY, from = EURO) => sql<string | null>`round(${converted(viewer, value, day, from)}, 2)::text`;

/** The shape `Money` of the contracts, for an amount that somebody typed or that was saved with its currency. */
export const money = (value: Sql, currency: Sql) => sql<z.input<typeof Money>>`jsonb_build_object('amount', ${value}::text, 'currency', ${currency})`;

/** The shape `TypedAmount` of the contracts: the amount as somebody typed it, and the same one for the screen. Null when nobody typed any. */
export const typedAmount = (viewer: Looks, value: Sql, currency: Sql) => sql<z.input<typeof TypedAmount> | null>`CASE WHEN ${value} IS NOT NULL THEN
  jsonb_build_object('typed', ${money(value, currency)}, 'amount', ${amount(viewer, value, TODAY, currency)}) END`;

/** The shape `Total` of the contracts, for a group of rows with a number of copies and a price in euro. What has no price, or no rate of exchange, is counted apart. */
export function total(viewer: Looks, copies: Sql, eur: Sql, day = TODAY) {
  const value = converted(viewer, sql`coalesce(sum(${copies} * ${eur}), 0)`, day, EURO);
  const all = sql`coalesce(sum(${copies}), 0)`;
  const priced = sql`CASE WHEN ${value} IS NULL THEN 0 ELSE coalesce(sum(${copies}) FILTER (WHERE ${eur} IS NOT NULL), 0) END`;
  return sql<z.input<typeof Total>>`jsonb_build_object('value', round(coalesce(${value}, 0), 2)::text, 'priced', ${priced}, 'unpriced', ${all} - ${priced})`;
}
