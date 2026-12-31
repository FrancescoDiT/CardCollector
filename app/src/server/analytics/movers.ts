// The versions whose price moved most (WU-51, step 7).
import "server-only";
import type { z } from "zod";
import type { movers } from "@/contracts/analytics.ts";
import type { Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, priceOn } from "../sql/price.ts";
import { ofCopy, printingBrief } from "../sql/printing.ts";
import { versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { endOf, ownedOn, rateDay } from "./owned.ts";
import { canCompare, eachDay, type Days } from "./period.ts";

type Movers = z.input<typeof movers.output>;
type Mover = Movers["byAmount"]["up"][number];

/** A few cents would be a large percentage, so on both evenings a card is worth at least this much, in euro whatever the currency is. */
const LEAST = 1;
const EACH = 5;
const ORDERS = ["upByAmount", "downByAmount", "upByRatio", "downByRatio"] as const;
type Row = Omit<Mover, "line"> & { condition: string } & Record<(typeof ORDERS)[number], number | null>;

/**
 * One row for each version, with the kind that has most copies. A version that the person did not have yet at the start is left out: its price of that day would tell that
 * somebody else has it. The change is the one of the two written amounts, so its order and its sign are those of the currency of the person.
 */
export async function moversIn(owner: Subject, viewer: Looks, game: Scope, days: Days): Promise<Movers> {
  const when = endOf(days);
  const base = sql`${days.base}::date`;
  const { rows: [least] } = await sql<{ amount: string | null }>`SELECT ${amount(viewer, sql`${LEAST}::numeric`, rateDay(when))} AS amount`.execute(db);
  if (!canCompare(days)) return { byAmount: { up: [], down: [] }, byRatio: { up: [], down: [] }, minimum: least!.amount };

  const place = (order: ReturnType<typeof sql>, side: ReturnType<typeof sql>) => sql`CASE WHEN ${side} THEN row_number() OVER (ORDER BY ${order}, variant_id)::int END`;
  const places = sql.join(ORDERS.map((order) => sql.ref(`o.${order}`)));
  const { rows } = await sql<Row>`
    WITH mine AS MATERIALIZED (
      SELECT o.* FROM (SELECT DISTINCT ON (variant_id) * FROM ${await ownedOn(owner, game, when)} every ORDER BY variant_id, copies DESC, holding_id) o
       WHERE o.eur >= ${LEAST} AND EXISTS (SELECT 1 FROM portfolio.holding h JOIN portfolio.movement m USING (holding_id)
                                            WHERE h.user_id = ${owner.userId} AND h.variant_id = o.variant_id AND m.occurred_on <= ${base})
    ), compared AS (
      SELECT o.*, ${amount(viewer, sql`at_start.eur`, base)}::numeric AS before, ${amount(viewer, sql`o.eur`, rateDay(when))}::numeric AS after
        FROM mine o JOIN LATERAL ${priceOn(owner, base, sql`o.variant_id`, sql`o.lang_code`, sql`o.condition_code`)} at_start ON at_start.eur >= ${LEAST}
    ), placed AS (
      SELECT *, ${place(sql`after - before DESC`, sql`after > before`)} AS "upByAmount", ${place(sql`after - before`, sql`after < before`)} AS "downByAmount",
             ${place(sql`after / before DESC`, sql`after > before`)} AS "upByRatio", ${place(sql`after / before`, sql`after < before`)} AS "downByRatio"
        FROM compared WHERE before IS NOT NULL AND after IS NOT NULL
    )
    SELECT ${printingBrief(viewer, "p", ofCopy(sql`o.lang_code`))} AS printing, ${versionBrief("v")} AS version, o.lang_code AS lang, o.condition_code AS condition,
           o.before::text AS before, o.after::text AS after, (o.after - o.before)::text AS change, (o.after / o.before - 1)::float8 AS ratio, ${places}
      FROM placed o JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p ON p.printing_id = o.printing_id
     WHERE least(${places}) <= ${EACH}`.execute(db);
  const lines = await linesOf(owner, viewer, rows, days);
  const whole = ({ printing, version, lang, before, after, change, ratio }: Row): Mover =>
    ({ printing, version, lang, before, after, change, ratio, line: [before, ...(lines.get(version.variantId) ?? []), after] });
  const first = (order: (typeof ORDERS)[number]) => rows.filter((row) => (row[order] ?? Infinity) <= EACH).sort((a, b) => a[order]! - b[order]!).map(whole);
  return { byAmount: { up: first("upByAmount"), down: first("downByAmount") }, byRatio: { up: first("upByRatio"), down: first("downByRatio") }, minimum: least!.amount };
}

/** Of a line, the two ends included. */
const POINTS = 61;

/** Some prices between the two evenings, for each version. Only to draw, so a day without a price is left out. */
async function linesOf(owner: Subject, viewer: Looks, rows: Row[], { base, to }: Days): Promise<Map<string, string[]>> {
  const all = eachDay(base, to);
  const steps = Math.min(all.length, POINTS) - 1;
  const between = Array.from({ length: Math.max(steps - 1, 0) }, (_, i) => all[Math.round(((i + 1) * (all.length - 1)) / steps)]!);
  if (rows.length === 0 || between.length === 0) return new Map();
  const { rows: lines } = await sql<{ variantId: string; line: string[] }>` -- as text, because pg would make numbers of the amounts
    SELECT o.variant_id::text AS "variantId", array_agg(${amount(viewer, sql`price.eur`, sql`at.day`)} ORDER BY at.day)::text[] AS line
      FROM unnest(${rows.map(({ version }) => version.variantId)}::bigint[], ${rows.map(({ lang }) => lang)}::text[], ${rows.map(({ condition }) => condition)}::text[])
           o (variant_id, lang_code, condition_code)
     CROSS JOIN unnest(${between}::date[]) at (day)
      JOIN LATERAL ${priceOn(owner, sql`at.day`, sql`o.variant_id`, sql`o.lang_code`, sql`o.condition_code`)} price ON price.eur IS NOT NULL
     GROUP BY o.variant_id`.execute(db);
  return new Map(lines.map(({ variantId, line }) => [variantId, line]));
}
