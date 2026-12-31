// The value of what a person owns, read as the app reads it and as the daily program saves it.
import { db, sql, type Trx } from "@/server/db.ts";
import { priceOf, priceOn, total } from "@/server/sql/price.ts";
import type { Viewer } from "@/server/session.ts";
import { self } from "@/server/subject.ts";

/** Everything that a test writes here goes away at its end. */
export async function forNothing(work: (trx: Trx) => Promise<void>) {
  const back = new Error("roll back");
  await db.transaction().execute(async (trx) => {
    await work(trx);
    throw back;
  }).catch((error: unknown) => {
    if (error !== back) throw error;
  });
}

const h = { variant: sql`h.variant_id`, lang: sql`h.lang_code`, condition: sql`h.condition_code` };
/** For each game, the copies and the value that somebody had in the evening of a day. */
export async function valueOn(trx: Trx, who: Viewer, day: string, today = false) {
  const price = today ? priceOf(self(who), h.variant, h.lang, h.condition) : priceOn(self(who), sql`${day}::date`, h.variant, h.lang, h.condition);
  const { rows } = await sql<{ game: number; total: { value: string; priced: number; unpriced: number } }>`
    SELECT p.game_id AS game, ${total({ ...who, currency: "EUR" }, sql`q.copies`, sql`pr.eur`)} AS total
      FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
      CROSS JOIN LATERAL (SELECT coalesce(sum(delta), 0)::int AS copies FROM portfolio.movement WHERE holding_id = h.holding_id AND occurred_on <= ${day}::date) q
      LEFT JOIN LATERAL ${price} pr ON true
     WHERE h.user_id = ${who.userId} AND q.copies > 0 GROUP BY 1 ORDER BY 1`.execute(trx);
  return rows.map(({ game, total: { value, priced, unpriced } }) => ({ game, value, priced, copies: priced + unpriced }));
}
export async function snapshotOn(trx: Trx, { userId }: Viewer, day: string) {
  await sql`SELECT portfolio.snapshot_value(${userId}, ${day}::date)`.execute(trx);
  return (await sql`SELECT game_id AS game, total_value::text AS value, priced_cards AS priced, cards AS copies FROM portfolio.value_daily
                     WHERE user_id = ${userId} AND day = ${day}::date ORDER BY 1`.execute(trx)).rows;
}

export const today = (await sql<{ day: string }>`SELECT current_date AS day`.execute(db)).rows[0]!.day;
export const daysBefore = (days: number) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
