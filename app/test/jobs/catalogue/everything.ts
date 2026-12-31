import { db, sql } from "@/server/db.ts";

/** Every row of the catalogue, of the links and of the prices, with the moment of its last change. */
export async function everything(): Promise<Record<string, string[]>> {
  const { rows: tables } = await sql<{ name: string }>`
    SELECT format('%s.%s', table_schema, table_name) AS name FROM information_schema.tables WHERE table_schema = 'catalog' OR table_schema = 'market' AND table_name ~ '^(product_ref|price)'`.execute(db);
  const all: Record<string, string[]> = {};
  for (const { name } of tables) all[name] = (await sql<{ row: string }>`SELECT t::text AS row FROM ${sql.table(name)} t ORDER BY 1`.execute(db)).rows.map(({ row }) => row);
  return all;
}
