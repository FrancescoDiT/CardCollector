import "server-only";
import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import { Pool, types } from "pg";
import type { DB } from "./db-types.ts";

types.setTypeParser(types.builtins.DATE, (day) => day); // a day stays "2026-12-24"

function connect() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 10_000,
    // Without JIT, because PostgreSQL spends more time compiling a query of ours than running it.
    options: "-c jit=off -c lock_timeout=10s -c statement_timeout=15s -c idle_in_transaction_session_timeout=30s",
  });
  // A connection that nobody is using can end, for example when PostgreSQL starts again. Without this line the whole app stops.
  pool.on("error", (error) => console.log(JSON.stringify({ at: new Date().toISOString(), database: "connection lost", error: String(error) })));
  // The same for one inside a transaction, between two queries. Its next query says what happened.
  pool.on("connect", (client) => client.on("error", () => {}));
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}

// Next.js puts this file in more than one bundle, and the development server loads it again after every change of the code: one pool is enough.
const kept = globalThis as typeof globalThis & { db?: Kysely<DB> };
export const db = (kept.db ??= connect());
/** What only reads can be called with the pool or inside a transaction. */
export type Reader = Kysely<DB>;
/** What writes asks for a transaction. */
export type Trx = Transaction<DB>;
export { sql };

const codeOf = (error: unknown) => (error as { code?: string } | null)?.code;

/** The name of the rule that the database refused, or null when the error is of another kind. */
export const ruleOf = (error: unknown): string | null =>
  codeOf(error)?.startsWith("23") ? ((error as { constraint?: string }).constraint ?? null) : null;

/** PostgreSQL stopped a transaction to let another one go on. It can start again. */
export const canStartAgain = (error: unknown) => codeOf(error) === "40P01" || codeOf(error) === "40001";
/** A row was kept by another transaction for more than `lock_timeout`. */
export const waitedTooLong = (error: unknown) => codeOf(error) === "55P03";

/**
 * Does a part that the database can refuse without stopping the rest.
 * Answers with the name of the refused rule, or null when the part is done.
 */
export async function attempt(trx: Trx, part: () => Promise<unknown>): Promise<string | null> {
  await sql`SAVEPOINT part`.execute(trx);
  try {
    await part();
  } catch (error) {
    const rule = ruleOf(error);
    if (!rule) throw error;
    await sql`ROLLBACK TO SAVEPOINT part`.execute(trx);
    return rule;
  }
  await sql`RELEASE SAVEPOINT part`.execute(trx);
  return null;
}
