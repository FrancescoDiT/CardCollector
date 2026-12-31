// The free copies beyond the number to keep (WU-50, steps 10 and 11). Every reading of the duplicates starts from the same rows, so list, totals and text agree.
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/trades.ts";
import { CardLanguage, PAGE_SIZE } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql } from "../db.ts";
import type { Viewer } from "../session.ts";
import { amount, priceOf, total } from "../sql/price.ts";
import { ofCopy, printingBrief } from "../sql/printing.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type Summary = z.input<typeof contracts.summary.output>;
type Offered = z.input<typeof contracts.list.output>["items"][number];
type LeftOut = z.input<typeof contracts.leftOut.output>["items"][number];
export type Asked = { game: Scope; lang: z.output<typeof CardLanguage> | null };

/**
 * Three parts of a query. `own` has the copies of the person in the chosen game. In `spare`, `extra` is how many copies of a version can go, whatever their language and
 * condition, and `gone` how many of them the rows before have already given. `offer` has the rows that give some, the most worn first, also of the versions left out (`out`).
 */
export async function offers({ userId }: Subject, { settings: { keepCopies } }: Viewer, game: Scope) {
  const ofTheGame = game === null ? sql`` : sql`JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing p USING (printing_id)`;
  return sql`
    own AS (
      SELECT h.holding_id, h.variant_id, h.lang_code, h.condition_code, h.quantity - h.allocated AS free, q.sort_order,
             sum(h.quantity) OVER v AS owned, sum(h.quantity - h.allocated) OVER v AS loose
        FROM portfolio.holding h JOIN market.card_condition q USING (condition_code) ${ofTheGame}
       WHERE h.user_id = ${userId} AND h.quantity > 0 AND ${await ofGame(game)}
      WINDOW v AS (PARTITION BY h.variant_id)
    ), spare AS (
      SELECT own.*, least(owned - ${keepCopies}::int, loose) AS extra, owned - ${keepCopies}::int - least(owned - ${keepCopies}::int, loose) AS blocked,
             variant_id IN (SELECT x.variant_id FROM portfolio.trade_exclusion x WHERE x.user_id = ${userId}) AS out,
             coalesce(sum(free) OVER (PARTITION BY variant_id ORDER BY sort_order DESC, lang_code, holding_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS gone
        FROM own WHERE owned > ${keepCopies}::int
    ), offer AS MATERIALIZED (
      SELECT holding_id, variant_id, lang_code, condition_code, sort_order, owned, loose, out, least(free, extra - gone) AS copies FROM spare WHERE free > 0 AND extra > gone)`;
}

/** The rows `o` of `offer` that a reading shows. The language comes after the choice, so it never offers a copy that would be kept without it. */
export const shown = (lang: Asked["lang"]) => sql`NOT o.out AND (${lang}::text IS NULL OR o.lang_code = ${lang})`;
/** The price of a row `o`, in its language and condition. It goes after LEFT JOIN LATERAL. */
export const priceOfRow = (owner: Subject) => priceOf(owner, sql`o.variant_id`, sql`o.lang_code`, sql`o.condition_code`);

const priced = async (owner: Subject, viewer: Viewer, { game, lang }: Asked) => sql`${await offers(owner, viewer, game)},
  priced AS MATERIALIZED (SELECT o.*, pr.eur FROM offer o LEFT JOIN LATERAL ${priceOfRow(owner)} pr ON true WHERE ${shown(lang)})`;

export async function offersSummary(owner: Subject, viewer: Viewer, asked: Asked): Promise<Summary> {
  const { rows: [found] } = await sql<Summary>`
    WITH ${await priced(owner, viewer, asked)}
    SELECT ${total(viewer, sql`o.copies`, sql`o.eur`)} AS value, count(DISTINCT o.variant_id)::int AS versions,
           (SELECT coalesce(sum(b.blocked), 0)::int FROM (SELECT DISTINCT variant_id, blocked FROM spare WHERE NOT out) b) AS blocked,
           ARRAY(SELECT DISTINCT lang_code FROM offer WHERE NOT out) AS languages,
           (SELECT count(DISTINCT variant_id)::int FROM offer WHERE out) AS "leftOut",
           jsonb_build_object('here', EXISTS (SELECT 1 FROM own), 'anywhere', EXISTS (SELECT 1 FROM portfolio.holding WHERE user_id = ${owner.userId} AND quantity > 0)) AS owns
      FROM priced o`.execute(db);
  const { languages, ...rest } = found!;
  return { ...rest, languages: CardLanguage.options.filter((lang) => languages.includes(lang)) };
}

/** A page of the list, one row for each version. */
export async function offersPage(owner: Subject, viewer: Viewer, asked: Asked, page: number) {
  const { rows } = await sql<Offered & { total: number }>`
    WITH ${await priced(owner, viewer, asked)},
    version AS (SELECT variant_id, owned, loose, sum(copies * eur) AS value, sum(copies) AS copies FROM priced GROUP BY variant_id, owned, loose),
    page AS (SELECT *, row_number() OVER (ORDER BY value DESC NULLS LAST, copies DESC, variant_id) AS at FROM version ORDER BY at LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE})
    SELECT t.total, ${printingBrief(viewer, "p", ofCopy(sql`(l.offers -> 0 ->> 'lang')`, sql`l.lang`))} AS printing, ${versionBrief("v")} AS version, r.owned::int AS owned, r.loose::int AS free, l.offers,
           ${amount(viewer, sql`r.value`)} AS value
      FROM (SELECT count(*)::int AS total FROM version) t LEFT JOIN page r ON true
      LEFT JOIN catalog.printing_variant v USING (variant_id) LEFT JOIN catalog.printing p USING (printing_id)
      LEFT JOIN LATERAL (
           SELECT jsonb_agg(jsonb_build_object('lang', o.lang_code, 'condition', o.condition_code, 'copies', o.copies, 'price', ${amount(viewer, sql`o.eur`)})
                            ORDER BY o.sort_order DESC, o.lang_code, o.holding_id) AS offers,
                  CASE WHEN count(DISTINCT o.lang_code) = 1 THEN min(o.lang_code) END AS lang FROM priced o WHERE o.variant_id = r.variant_id) l ON true
     ORDER BY r.at`.execute(db);
  const { total: all } = rows[0]!;
  const items = rows.flatMap(({ total: _, ...item }): Offered[] => (item.offers === null ? [] : [item]));
  return { items, page, pages: Math.max(1, Math.ceil(all / PAGE_SIZE)), total: all };
}

/** A page of the versions that would be offered now, if the person had not left them out. */
export async function leftOutPage(owner: Subject, viewer: Viewer, game: Scope, page: number) {
  const { rows } = await sql<LeftOut & { total: number }>`
    WITH ${await offers(owner, viewer, game)},
    page AS (
      SELECT v.variant_id, row_number() OVER (ORDER BY ${viewer.language === "it" ? sql`s.order_it` : sql`s.order_en`} NULLS LAST, ${versionOrder("v")}) AS at
        FROM (SELECT DISTINCT variant_id FROM offer WHERE out) o JOIN catalog.printing_variant v USING (variant_id) LEFT JOIN catalog.printing_search s USING (printing_id)
       ORDER BY at LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE})
    SELECT t.total, ${printingBrief(viewer, "p")} AS printing, ${versionBrief("v")} AS version
      FROM (SELECT count(DISTINCT variant_id)::int AS total FROM offer WHERE out) t LEFT JOIN page r ON true
      LEFT JOIN catalog.printing_variant v USING (variant_id) LEFT JOIN catalog.printing p USING (printing_id) ORDER BY r.at`.execute(db);
  const { total: all } = rows[0]!;
  const items = rows.flatMap(({ total: _, ...item }): LeftOut[] => (item.printing === null ? [] : [item]));
  return { items, page, pages: Math.max(1, Math.ceil(all / PAGE_SIZE)), total: all };
}
