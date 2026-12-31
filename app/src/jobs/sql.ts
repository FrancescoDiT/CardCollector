// The pieces of SQL that the programs have in common.
import { sql } from "@/server/db.ts";
import type { Game } from "./prices/files.ts";

export const gameId = (code: Game) => sql`(SELECT game_id FROM catalog.game WHERE code = ${code})`;
export const sourceId = (code: string) => sql`(SELECT source_id FROM ingest.source WHERE code = ${code})`;

/** A list as a table `n` of a statement. It is one parameter, also with thousands of rows. A field that a row does not have is null. */
export const rowsOf = (rows: readonly object[], columns: string) => sql`json_to_recordset(${JSON.stringify(rows)}::json) AS n (${sql.raw(columns)})`;

/** A whole catalogue in one parameter would need too much memory, here and in PostgreSQL. */
export function* inParts<T>(rows: readonly T[], size = 5000): Generator<T[]> {
  for (let from = 0; from < rows.length; from += size) yield rows.slice(from, from + size);
}
