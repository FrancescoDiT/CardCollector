// The two ends of a period and what came in or left between them (WU-51, step 4). A copy that comes in counts at the price of its day, one that leaves too, and the rest of the
// change is of the prices. The statement reads the price at the start, at the end and on the day of each movement, never of every day.
import "server-only";
import type { z } from "zod";
import type { Total } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { firstAfter, lastBefore, priceOn, total } from "../sql/price.ts";
import type { Subject } from "../subject.ts";
import { endOf, priceAt } from "./owned.ts";
import type { Days } from "./period.ts";

type Ends = {
  copies: number; cards: number; value: z.input<typeof Total>;
  /** One of the copies at the end has a price, also without a rate of exchange. */
  priced: boolean;
  startCopies: number; startValue: z.input<typeof Total>;
  added: number; removed: number;
  /** What came in less what left. */
  fromCards: string;
};

/**
 * Where a day has no price: a movement counts at the first price after it, or at the one of the end; copies owned at the start come in with their first price; and copies whose
 * price is too old at the end leave with the last one they had. A movement of today has the price of today, because the history has it only after the daily program.
 */
export async function endsOf(owner: Subject, viewer: Looks, game: Scope, days: Days): Promise<Ends> {
  const [base, end] = [sql`${days.base}::date`, sql`${days.to}::date`];
  const kind = [sql`o.variant_id`, sql`o.lang_code`, sql`o.condition_code`] as const;
  const { rows: [ends] } = await sql<Ends>`
    WITH own AS MATERIALIZED (   -- every kind of copy with a movement up to the end
      SELECT h.holding_id, h.variant_id, h.lang_code, h.condition_code, p.printing_id, q.before, q.after, q.added, q.removed
        FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
        JOIN LATERAL (SELECT coalesce(sum(m.delta) FILTER (WHERE m.occurred_on <= ${base}), 0)::int AS before, sum(m.delta)::int AS after,
                             coalesce(sum(m.delta) FILTER (WHERE m.occurred_on > ${base} AND m.delta > 0), 0)::int AS added,
                             coalesce(-sum(m.delta) FILTER (WHERE m.occurred_on > ${base} AND m.delta < 0), 0)::int AS removed
                        FROM portfolio.movement m WHERE m.holding_id = h.holding_id AND m.occurred_on <= ${end}) q ON q.after IS NOT NULL
       WHERE h.user_id = ${owner.userId} AND ${await ofGame(game)}
    ), ends AS MATERIALIZED (    -- no price is looked for at the start for copies that were not there yet
      SELECT o.*, at_start.eur AS was, at_end.eur AS is_now
        FROM own o LEFT JOIN LATERAL ${priceOn(owner, base, sql`CASE WHEN o.before > 0 THEN o.variant_id END`, sql`o.lang_code`, sql`o.condition_code`)} at_start ON true
        LEFT JOIN LATERAL ${priceAt(owner, endOf(days), "o")} at_end ON true
    ), moves AS MATERIALIZED (   -- read once here and used twice below
      SELECT o.holding_id, m.occurred_on AS day, m.delta, CASE WHEN m.occurred_on = current_date THEN o.is_now ELSE that_day.eur END AS value
        FROM ends o JOIN portfolio.movement m USING (holding_id) LEFT JOIN LATERAL ${priceOn(owner, sql`m.occurred_on`, ...kind)} that_day ON true
       WHERE o.added + o.removed > 0 AND m.occurred_on > ${base} AND m.occurred_on <= ${end}
    ), pieces AS (               -- the euro that came in or left, each with its day
      SELECT day, sum(delta * value) AS eur FROM moves WHERE value IS NOT NULL GROUP BY day
      UNION ALL
      SELECT coalesce(later.day, ${end}), sum(m.delta * coalesce(later.eur, o.is_now))
        FROM moves m JOIN ends o USING (holding_id) LEFT JOIN LATERAL ${firstAfter(owner, sql`m.day`, end, ...kind)} later ON true
       WHERE m.value IS NULL GROUP BY 1
      UNION ALL
      SELECT coalesce(later.day, ${end}), sum(o.before * coalesce(later.eur, o.is_now))
        FROM ends o LEFT JOIN LATERAL ${firstAfter(owner, base, end, ...kind)} later ON true
       WHERE o.before > 0 AND o.was IS NULL GROUP BY 1
      UNION ALL
      SELECT last.day, -sum(last.eur * (SELECT sum(m.delta) FROM portfolio.movement m WHERE m.holding_id = o.holding_id AND m.occurred_on <= last.day))
        FROM ends o CROSS JOIN LATERAL ${lastBefore(owner, base, end, ...kind)} last
       WHERE o.is_now IS NULL GROUP BY 1
    )
    SELECT coalesce(sum(o.after), 0)::int AS copies, (count(DISTINCT o.printing_id) FILTER (WHERE o.after > 0))::int AS cards,
           ${total(viewer, sql`o.after`, sql`o.is_now`, end)} AS value, coalesce(bool_or(o.after > 0 AND o.is_now IS NOT NULL), false) AS priced,
           coalesce(sum(o.before), 0)::int AS "startCopies", ${total(viewer, sql`o.before`, sql`o.was`, base)} AS "startValue",
           coalesce(sum(o.added), 0)::int AS added, coalesce(sum(o.removed), 0)::int AS removed,
           (SELECT round(coalesce(sum(market.convert(eur, 'EUR', ${viewer.currency}, day)), 0), 2)::text FROM pieces) AS "fromCards"
      FROM ends o`.execute(db);
  return ends!;
}
