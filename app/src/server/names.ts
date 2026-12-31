import "server-only";
import { NAME_LENGTH } from "@/contracts/values.ts";
import { sql, type Reader } from "./db.ts";

/** The things of a person that have a name of their own. */
type Named = "collection" | "custom_set" | "place" | "saved_filter";

/** The rows of the person with this name, except one. Capital letters and the spaces at the two ends do not count, while the rule of the database compares the exact letters. */
const sameName = (table: Named, userId: string, name: unknown, except: string | null) => sql`
  SELECT 1 FROM ${sql.table(`portfolio.${table}`)} t
   WHERE t.user_id = ${userId} AND lower(btrim(t.name)) = lower(btrim(${name})) AND t.${sql.ref(`${table}_id`)} IS DISTINCT FROM ${except}::bigint`;

/** Whether something else has this name. Asked after the lock, the answer stays right until the end of the transaction. */
export async function hasName(q: Reader, table: Named, userId: string, name: string, except: string | null = null): Promise<boolean> {
  return (await sameName(table, userId, sql`${name}::text`, except).execute(q)).rows.length > 0;
}

/** This name, or the same one with the first free number, "Dragons (2)". For what comes back with an undo. The number has to fit in the longest name. */
export async function freeName(q: Reader, table: Named, userId: string, name: string, except: string | null = null): Promise<string> {
  const { rows } = await sql<{ name: string }>`
    SELECT c.name
      FROM (SELECT 1 AS n, ${name}::text AS name
            UNION ALL
            SELECT n, rtrim(left(${name}::text, ${NAME_LENGTH} - length(e.nd))) || e.nd FROM generate_series(2, 10000) n, LATERAL (SELECT ' (' || n || ')' AS nd) e) c
     WHERE NOT EXISTS (${sameName(table, userId, sql.ref("c.name"), except)})
     ORDER BY c.n LIMIT 1`.execute(q);
  return rows[0]!.name;
}
