// market.price_history: the price of each day of the versions that somebody has or had. The value is computed from it.
import { sql } from "@/server/db.ts";
import type { Context } from "../context.ts";
import { linkedVersions } from "../prices/current.ts";
import { daysFrom, PRICE_DAYS } from "../prices/days.ts";
import { pricesIfReadable, without, type Game, type Price, type SavedFile } from "../prices/files.ts";

export type Saved = {
  files: SavedFile[];
  /** The single cards of each game that has links. */
  singles: Map<Game, Set<string>>;
  /** The names of the files that could not be read: they count as if they were not there. */
  leftOut: Set<string>;
};

/** Adds the prices that are missing for the days of one person, and answers with how many. A price that is there stays. */
export async function writeHistory({ db, signal }: Context, userId: string, from: string, until: string, saved: Saved): Promise<number> {
  // Also what this person has not any more: the copies were there on some of the past days.
  const { rows: held } = await sql<{ variantId: string }>`SELECT DISTINCT variant_id::text AS "variantId" FROM portfolio.holding WHERE user_id = ${userId}`.execute(db);
  let added = 0;
  for (const [game, singles] of saved.singles) {
    const linked = await linkedVersions(db, game, singles, held.map(({ variantId }) => variantId));
    if (linked.length === 0) continue;
    const files = saved.files.filter((file) => file.game === game);
    let waiting = linked;
    for (const file of files.filter(({ day }) => day >= from && day <= until)) {
      signal.throwIfAborted();
      const prices = await pricesIfReadable(file, linked, saved.leftOut);
      added += await write(file.day, prices);
      if (file.day === from) waiting = without(waiting, prices);
    }
    // What has no price on the first day takes the last one of the days before.
    for (const file of files.filter(({ day }) => day < from && day > daysFrom(from, -PRICE_DAYS)).reverse()) {
      if (waiting.length === 0) break;
      signal.throwIfAborted();
      const prices = await pricesIfReadable(file, waiting, saved.leftOut);
      added += await write(file.day, prices);
      waiting = without(waiting, prices);
    }
  }
  return added;

  async function write(day: string, prices: Price[]): Promise<number> {
    const { numAffectedRows } = await sql`
      INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, metric, reference_price)
      SELECT p.variant_id, s.source_id, ${day}::date, 'EUR', 'trend', p.price
        FROM unnest(${prices.map(({ variantId }) => variantId)}::bigint[], ${prices.map(({ price }) => price)}::numeric[]) AS p (variant_id, price), ingest.source s
       WHERE s.code = 'cardmarket' ON CONFLICT DO NOTHING`.execute(db);
    return Number(numAffectedRows);
  }
}
