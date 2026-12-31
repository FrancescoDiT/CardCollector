// The price of each version of a card, and its line for the ones that are owned (WU-46, step 2).
import "server-only";
import type { z } from "zod";
import type { prices } from "@/contracts/card-page.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, priceOf } from "../sql/price.ts";
import { versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type Version = z.input<typeof prices.output>["versions"][number];
type History = NonNullable<Version["history"]>;
type Row = Pick<Version, "variantId" | "price"> & { start: string; release: string | null; points: History["points"] | null };

function historyOf({ start, release, points }: Row): Version["history"] {
  const [first, last] = [points?.at(0), points?.at(-1)];
  if (!points || !first || !last) return null;
  const all = points.map(({ price }) => Number(price));
  const least = Number(first.price);
  return {
    points,
    low: Math.min(...all).toFixed(2),
    high: Math.max(...all).toFixed(2),
    change: points.length > 1 && least > 0 ? Number(last.price) / least - 1 : null,
    startsWith: first.day === start ? "period" : first.day === release ? "release" : "firstPrice",
  };
}

/** `days` back from today, and the evening before them to compare with. Null when the card does not exist, or has no version. */
export async function pricesOf(owner: Subject, viewer: Looks, printingId: string, days: number): Promise<Version[] | null> {
  const { rows } = await sql<Row>`
    SELECT v.variant_id::text AS "variantId", ${amount(viewer, sql`today.eur`)} AS price, since.start, since.release, line.points
      FROM catalog.printing p JOIN catalog.card_set s USING (set_id) JOIN catalog.printing_variant v USING (printing_id)
      LEFT JOIN LATERAL ${priceOf(owner, sql`v.variant_id`)} today ON true
     CROSS JOIN LATERAL ( -- a line never tells since when somebody else has the card, so it starts on the first day on which this person had a copy
       SELECT current_date - ${days}::int AS start, coalesce(p.released_on, s.released_on) AS release, min(m.occurred_on) AS mine, coalesce(sum(m.delta), 0) AS copies
         FROM portfolio.holding o JOIN portfolio.movement m USING (holding_id) WHERE o.variant_id = v.variant_id AND o.user_id = ${owner.userId}) since
     CROSS JOIN LATERAL (SELECT greatest(since.start, since.release, since.mine) AS day) first
      LEFT JOIN LATERAL ( -- one source, one currency and one measure for the whole line, or a day in dollars between two in euro would look like a jump
       SELECT h.source_id, h.currency, h.metric FROM market.price_history h
        WHERE h.variant_id = v.variant_id AND h.captured_on >= first.day AND h.lang_code IS NULL AND h.condition_code IS NULL AND since.copies > 0 AND today.eur IS NOT NULL
        ORDER BY (h.source_id = ${owner.priceSourceId}::smallint) DESC NULLS LAST, h.captured_on DESC, h.source_id, h.currency LIMIT 1) one ON true
      LEFT JOIN LATERAL (
       SELECT jsonb_agg(jsonb_build_object('day', x.day, 'price', x.price) ORDER BY x.day) AS points
         FROM (SELECT h.captured_on AS day, ${amount(viewer, sql`h.reference_price`, sql`h.captured_on`, sql`h.currency`)} AS price FROM market.price_history h
                WHERE h.variant_id = v.variant_id AND h.captured_on >= first.day AND h.lang_code IS NULL AND h.condition_code IS NULL
                  AND h.source_id = one.source_id AND h.currency = one.currency AND h.metric = one.metric) x
        WHERE x.price IS NOT NULL) line ON true -- a day without a rate of exchange has no point
     WHERE p.printing_id = ${printingId} ORDER BY ${versionOrder("v")}`.execute(db);
  return rows.length === 0 ? null : rows.map((row) => ({ variantId: row.variantId, price: row.price, history: historyOf(row) }));
}
