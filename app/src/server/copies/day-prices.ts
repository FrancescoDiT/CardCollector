// What the versions of a card were worth on a past day (WU-45, step 2). The database keeps the past prices of the owned cards only, and the form is mostly about
// cards that are not owned yet: for those there are the saved files of the daily prices.
import "server-only";
import type { z } from "zod";
import type { dayPrices } from "@/contracts/copies.ts";
import { daysFrom, PRICE_DAYS } from "@/jobs/prices/days.ts";
import { pricesOf, savedFiles, suffixOf, type Game, type Linked, type Price } from "@/jobs/prices/files.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, priceOn } from "../sql/price.ts";
import { versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type DayPrice = z.input<typeof dayPrices.output>["prices"][number];
type Row = DayPrice & { priced: boolean; finish: string; externalId: string | null; game: Game };

/** From the newest file up to that day, not older than sixty days. A file that cannot be read to its end, or without its columns, counts as missing. */
async function fromFiles(game: Game, linked: Linked[], day: string): Promise<{ day: string; prices: Price[] } | null> {
  if (linked.length === 0) return null;
  const files = (await savedFiles()).filter((file) => file.game === game && file.day <= day && file.day > daysFrom(day, -PRICE_DAYS));
  for (const file of files.reverse()) {
    try {
      return { day: file.day, prices: await pricesOf(file, linked) };
    } catch {
      continue;
    }
  }
  return null;
}

/** One line for each version, in the order of the form. Nothing before the release nor after today. Null when the card does not exist. */
export async function pricesOn(owner: Subject, viewer: Looks, printingId: string, day: string): Promise<DayPrice[] | null> {
  const that = sql`${day}::date`;
  // The app has no list of the single cards, and a few links are to something else, like a box. Those have never had a price in `price_current`.
  const { rows } = await sql<Row>`
    SELECT v.variant_id::text AS "variantId", ${amount(viewer, sql`price.eur`, that)} AS price, price.day, price.eur IS NOT NULL AS priced, v.finish, g.code AS game,
           (SELECT min(r.external_id) FROM market.product_ref r JOIN ingest.source s USING (source_id)
             WHERE r.variant_id = v.variant_id AND s.code = 'cardmarket' AND ${that} BETWEEN out.released_on AND current_date
               AND EXISTS (SELECT 1 FROM market.price_current c WHERE c.variant_id = r.variant_id AND c.source_id = r.source_id)) AS "externalId"
      FROM catalog.printing p JOIN catalog.card_set e USING (set_id) JOIN catalog.game g ON g.game_id = p.game_id JOIN catalog.printing_variant v USING (printing_id)
     CROSS JOIN LATERAL (SELECT coalesce(p.released_on, e.released_on, '-infinity') AS released_on) out
      LEFT JOIN LATERAL ${priceOn(owner, that, sql`v.variant_id`)} price ON ${that} BETWEEN out.released_on AND current_date
     WHERE p.printing_id = ${printingId} ORDER BY ${versionOrder("v")}`.execute(db);
  if (rows.length === 0) return null;

  const { game } = rows[0]!;
  const linked = rows.flatMap(({ variantId, finish, priced, externalId }) => (priced || !externalId || suffixOf(game, finish) === null ? [] : { variantId, finish, externalId }));
  const saved = await fromFiles(game, linked, day);
  const { rows: converted } = saved?.prices.length
    ? await sql<Pick<DayPrice, "variantId" | "price">>`
        SELECT f.variant_id AS "variantId", ${amount(viewer, sql`f.eur`, that)} AS price
          FROM unnest(${saved.prices.map(({ variantId }) => variantId)}::text[], ${saved.prices.map(({ price }) => price)}::numeric[]) f (variant_id, eur)`.execute(db)
    : { rows: [] };
  const inFile = new Map(converted.map(({ variantId, price }) => [variantId, price]));
  return rows.map(({ variantId, ...row }) => {
    const price = row.price ?? inFile.get(variantId) ?? null;
    return { variantId, price, day: price === null ? null : row.price === null ? saved!.day : row.day };
  });
}
