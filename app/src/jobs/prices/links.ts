// The links from a version to its product at Cardmarket and TCGplayer (04, import rule 9). Every import that finds them writes them only here.
import { sql, type Reader, type Trx } from "@/server/db.ts";
import { sourceId } from "../sql.ts";
import { writeCurrentFromFiles } from "./current.ts";
import type { Game } from "./files.ts";

export type LinkSource = "cardmarket" | "tcgplayer";
/** One for each version. Null when the version has no product any more: its link goes away. */
export type Link = { variantId: string; externalId: string | null };

/** The ones that are not already as they have to be. `old`: the version has now another link, which goes away. */
async function toWrite(from: Reader, source: LinkSource, links: Link[]): Promise<(Link & { old: boolean })[]> {
  if (new Set(links.map(({ variantId }) => variantId)).size < links.length) throw new Error("two links for one version");
  const { rows } = await sql<Link & { old: boolean }>`
    SELECT l.variant_id::text AS "variantId", l.external_id AS "externalId", r.now IS NOT NULL AS old
      FROM unnest(${links.map(({ variantId }) => variantId)}::bigint[], ${links.map(({ externalId }) => externalId)}::text[]) AS l (variant_id, external_id)
     CROSS JOIN LATERAL (SELECT array_agg(external_id) AS now FROM market.product_ref r JOIN ingest.source s USING (source_id)
                          WHERE s.code = ${source} AND r.variant_id = l.variant_id) r
     WHERE r.now IS DISTINCT FROM CASE WHEN l.external_id IS NOT NULL THEN ARRAY[l.external_id] END`.execute(from);
  return rows;
}

/**
 * Before the transaction that writes the links: the days since the first copy of each version whose link is new or changes have to be computed again,
 * for each person who has it or had it. After a stop between the two the next run finds the link still to write, and marks again.
 * No refresh of the value can run between the two, so both are done by the program that has the lock (`alone`).
 */
export async function markBeforeLinks(db: Reader, source: LinkSource, links: Link[]): Promise<void> {
  if (source !== "cardmarket") return; // the prices of the others are not saved
  const changed = await toWrite(db, source, links);
  const { rows: people } = await sql<{ userId: string; day: string }>`
    SELECT h.user_id::text AS "userId", min(m.occurred_on)::text AS day FROM portfolio.holding h JOIN portfolio.movement m USING (holding_id)
     WHERE h.variant_id = ANY(${changed.map(({ variantId }) => variantId)}::bigint[]) GROUP BY h.user_id ORDER BY h.user_id`.execute(db);
  for (const { userId, day } of people) await markValueDue(db, userId, day);
}

/** One person for each transaction: the administrator can change by hand, and that locks two people (WU-13). */
export const markValueDue = (db: Reader, userId: string, day: string) => sql`SELECT portfolio.mark_value_due(${userId}, ${day}::date)`.execute(db);

/**
 * The last thing of the transaction of an import, because the versions have to be there. A link that is already right is not written.
 * The prices of a link that goes away belong to another product, so they go with it. The new links of Cardmarket have their current price at once, from the
 * saved files: `filesLeftOut` are the ones that could not be read, for the `stats` of the import.
 */
export async function writeLinks(trx: Trx, source: LinkSource, game: Game, links: Link[]): Promise<{ changed: number; filesLeftOut: string[] }> {
  const changed = await toWrite(trx, source, links);
  const old = changed.filter((link) => link.old).map(({ variantId }) => variantId);
  if (old.length > 0) {
    for (const table of ["product_ref", "price_history", "price_current"]) {
      await sql`DELETE FROM ${sql.table(`market.${table}`)} WHERE variant_id = ANY(${old}::bigint[]) AND source_id = ${sourceId(source)}`.execute(trx);
    }
  }
  const linked = changed.filter(({ externalId }) => externalId !== null);
  await sql`
    INSERT INTO market.product_ref (source_id, external_id, variant_id)
    SELECT s.source_id, l.external_id, l.variant_id FROM ingest.source s,
           unnest(${linked.map(({ variantId }) => variantId)}::bigint[], ${linked.map(({ externalId }) => externalId)}::text[]) AS l (variant_id, external_id)
     WHERE s.code = ${source}`.execute(trx);
  const filesLeftOut = source === "cardmarket" ? await writeCurrentFromFiles(trx, game, linked.map(({ variantId }) => variantId)) : [];
  return { changed: changed.length, filesLeftOut };
}
