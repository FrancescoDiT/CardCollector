// market.price_current: the last price of each version that has a link, one row for the whole catalogue.
import { sql, type Reader, type Trx } from "@/server/db.ts";
import { daysFrom, PRICE_DAYS, today } from "./days.ts";
import { pricesIfReadable, savedFiles, suffixOf, without, type Game, type Linked, type Price } from "./files.ts";
import { savedSingles } from "./singles.ts";

/** The versions of a game that can have a price: with a link to a single card, and a column for their finish. Only these versions, or all of them. */
export async function linkedVersions(from: Reader, game: Game, singles: Set<string>, only: string[] | null = null): Promise<Linked[]> {
  const { rows } = await sql<Linked>`
    SELECT DISTINCT ON (r.variant_id) r.variant_id::text AS "variantId", r.external_id AS "externalId", v.finish
      FROM market.product_ref r JOIN ingest.source s USING (source_id) JOIN catalog.printing_variant v USING (variant_id)
      JOIN catalog.printing p USING (printing_id) JOIN catalog.game g USING (game_id)
     WHERE s.code = 'cardmarket' AND g.code = ${game} AND (${only}::bigint[] IS NULL OR r.variant_id = ANY(${only}::bigint[]))
     ORDER BY r.variant_id, r.external_id`.execute(from);
  return rows.filter(({ externalId, finish }) => singles.has(externalId) && suffixOf(game, finish) !== null);
}

/** Writes the prices of a day, and never over the ones of a later day. */
export async function writeCurrent(trx: Trx, day: string, prices: Price[]): Promise<void> {
  await sql`
    INSERT INTO market.price_current AS c (variant_id, source_id, currency, metric, reference_price, metrics, captured_on)
    SELECT p.variant_id, s.source_id, 'EUR', 'trend', p.price, p.metrics, ${day}::date
      FROM unnest(${prices.map(({ variantId }) => variantId)}::bigint[], ${prices.map(({ price }) => price)}::numeric[], ${prices.map(({ metrics }) => JSON.stringify(metrics))}::jsonb[])
           AS p (variant_id, price, metrics), ingest.source s
     WHERE s.code = 'cardmarket'
        ON CONFLICT (variant_id, source_id, currency, lang_code, condition_code) DO UPDATE
       SET metric = excluded.metric, reference_price = excluded.reference_price, metrics = excluded.metrics, captured_on = excluded.captured_on
     WHERE c.captured_on <= excluded.captured_on`.execute(trx);
}

/**
 * The current price of some versions from the saved files, the newest first, until each version has one. It opens no row of `prices`: a new good row
 * for an old file would hide that the files have stopped. Answers with the names of the files that it could not read.
 */
export async function writeCurrentFromFiles(trx: Trx, game: Game, variantIds: string[]): Promise<string[]> {
  const singles = variantIds.length > 0 ? await savedSingles(game) : null;
  if (!singles) return [];
  let waiting = await linkedVersions(trx, game, singles, variantIds);
  const limit = daysFrom(await today(trx), -PRICE_DAYS);
  const files = (await savedFiles()).filter((file) => file.game === game && file.day > limit).reverse();
  const leftOut = new Set<string>();
  for (const file of files) {
    if (waiting.length === 0) break;
    const prices = await pricesIfReadable(file, waiting, leftOut);
    await writeCurrent(trx, file.day, prices);
    waiting = without(waiting, prices);
  }
  return [...leftOut];
}
