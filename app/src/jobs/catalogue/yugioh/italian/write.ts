// What the two sources of the Italian data have in common: which printing a code belongs to, and how names and codes are written.
import { sql, type Reader, type Trx } from "@/server/db.ts";
import { gameId, rowsOf } from "../../../sql.ts";

/** One card with one code and one rarity in a set. Two pictures told apart by hand (WU-12) have more ids here, because they have the same codes. */
export type Printing = { ids: string[]; setId: string; card: string; code: string; rarity: string };

export async function listedPrintings(db: Reader): Promise<ReadonlyMap<string, Printing[]>> {
  const { rows } = await sql<Printing>`
    SELECT array_agg(p.printing_id::text) AS ids, p.set_id::text AS "setId", c.name AS card, p.collector_number AS code, r.name AS rarity
      FROM catalog.printing p JOIN catalog.card c USING (card_id) JOIN catalog.rarity r USING (rarity_id)
     WHERE p.game_id = ${gameId("yugioh")} AND p.retired_on IS NULL GROUP BY p.set_id, c.card_id, p.collector_number, r.rarity_id`.execute(db);
  return Map.groupBy(rows, ({ setId }) => setId);
}

/** The rows of a list that are not written, by the reason. */
export type LeftOut = Record<string, string[]>;
export const leaveOut = (leftOut: LeftOut, reason: string, row: string) => void (leftOut[reason] ??= []).push(row);

/** `row` is how the row of the source is called in the log. */
export type Found = { printing: Printing; code: string; row: string };

/** Writes the codes that were read. Two codes for one printing are a mistake of somebody, so neither is written. */
export async function writeCodes(trx: Trx, found: readonly Found[], leftOut: LeftOut): Promise<{ printings: Set<Printing>; written: number }> {
  const byPrinting = Map.groupBy(found, ({ printing }) => printing);
  for (const [printing, rows] of byPrinting) {
    if (new Set(rows.map(({ code }) => code)).size === 1) continue;
    for (const { row } of rows) leaveOut(leftOut, "two codes for one printing", row);
    byPrinting.delete(printing);
  }
  const codes = [...byPrinting].flatMap(([{ ids }, [row]]) => ids.map((id) => ({ id, code: row!.code })));
  const { numAffectedRows } = await sql`
    MERGE INTO catalog.printing_i18n i USING ${rowsOf(codes, "id bigint, code text")} ON i.printing_id = n.id AND i.lang_code = 'it'
    WHEN MATCHED AND i.printed_code IS DISTINCT FROM n.code THEN UPDATE SET printed_code = n.code
    WHEN NOT MATCHED THEN INSERT (printing_id, lang_code, printed_code) VALUES (n.id, 'it', n.code)`.execute(trx);
  return { printings: new Set(byPrinting.keys()), written: Number(numAffectedRows ?? 0) };
}
