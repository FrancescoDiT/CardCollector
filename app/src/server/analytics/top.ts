import "server-only";
import type { z } from "zod";
import type { top } from "@/contracts/analytics.ts";
import type { Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount } from "../sql/price.ts";
import { ofCopy, printingBrief } from "../sql/printing.ts";
import type { Subject } from "../subject.ts";
import { endOf, ownedOn, rateDay } from "./owned.ts";
import type { Days } from "./period.ts";

const MOST = 10;

/**
 * The cards that hold most of the value (WU-51, step 9), each with all its versions and languages. Only the copies with a price count, and without a rate of exchange none
 * has.
 */
export async function topOn(owner: Subject, viewer: Looks, game: Scope, days: Days): Promise<z.input<typeof top.output>> {
  const when = endOf(days);
  const { rows: [found] } = await sql<z.input<typeof top.output>>`
    WITH card AS MATERIALIZED (
      SELECT printing_id, sum(copies)::int AS copies, sum(copies * eur) AS eur, (array_agg(lang_code ORDER BY copies * eur DESC, holding_id))[1] AS lang
        FROM ${await ownedOn(owner, game, when)} o WHERE eur IS NOT NULL AND ${amount(viewer, sql`1`, rateDay(when))} IS NOT NULL GROUP BY printing_id
    ), first AS MATERIALIZED (SELECT * FROM card ORDER BY eur DESC, printing_id LIMIT ${MOST})
    SELECT (SELECT count(*)::int FROM card) AS cards, coalesce((SELECT sum(eur) FROM first) / (SELECT sum(eur) FROM card), 0)::float8 AS share,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('printing', ${printingBrief(viewer, "p", ofCopy(sql`f.lang`))}, 'lang', f.lang, 'copies', f.copies,
                     'value', ${amount(viewer, sql`f.eur`, rateDay(when))}, 'share', f.eur / (SELECT sum(eur) FROM card)) ORDER BY f.eur DESC, f.printing_id), '[]')
              FROM first f JOIN catalog.printing p USING (printing_id)) AS items`.execute(db);
  return found!;
}
