// What a program that writes the catalogue, the prices or the daily data works with: one connection to the database, which has the lock.
import { Client } from "pg";
import { Kysely, PostgresDialect, type PostgresPool, type PostgresPoolClient } from "kysely";
import { sql } from "@/server/db.ts";
import type { DB } from "@/server/db-types.ts";

export type Context = {
  /**
   * The only connection of the program. The pool of src/server/db.ts would stop a long statement after 15 seconds.
   * It does one thing at a time, so inside a transaction use the transaction: a statement on `db` would wait for its end, and never have it.
   */
  db: Kysely<DB>;
  /** Ends when the program has to stop, or when the connection is lost and with it the lock. Give it to what takes long. */
  signal: AbortSignal;
  /** Whether some row of the log is `failed`. `record` writes it. */
  failed: boolean;
};

/** The words of a command mean nothing to its part. */
export class WrongWords extends Error {}

/** Without limits of time: an import can read files for minutes inside its transaction. PostgreSQL notices within a second that the program was killed, and frees the lock. */
const OPTIONS = "-c statement_timeout=0 -c idle_in_transaction_session_timeout=0 -c client_connection_check_interval=1s";

/** Kysely wants a pool. This one has one connection and never makes another one, because the new one would not have the lock. */
async function onlyConnection(onLost: (error: Error) => void): Promise<PostgresPool> {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10_000, options: OPTIONS });
  client.on("error", onLost); // without a listener the whole program ends
  await client.connect();
  const query = client.query.bind(client) as PostgresPoolClient["query"];
  let free: Promise<void> = Promise.resolve();
  return {
    options: {},
    connect: async () => {
      const before = free;
      const { promise, resolve: release } = Promise.withResolvers<void>();
      free = promise;
      await before;
      return { query, release: () => release() };
    },
    end: () => client.end(),
  };
}

/**
 * Runs the work alone: the lock 8 is of who writes with a program (7 is the value of a person, 9 a download). False when another program has it.
 * Only who has the lock opens a row of the log, so a row that is still `running` is of a program that was stopped.
 */
export async function alone(stop: AbortSignal, work: (context: Context) => Promise<unknown>): Promise<boolean> {
  const lost = new AbortController();
  const pool = await onlyConnection((error) => lost.abort(new Error("the connection to the database was lost", { cause: error })));
  const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
  try {
    const { rows: [lock] } = await sql<{ mine: boolean }>`SELECT pg_try_advisory_lock(8, 0) AS mine`.execute(db);
    if (!lock!.mine) return false;
    await sql`UPDATE ingest.sync_run SET status = 'failed', finished_at = greatest(clock_timestamp(), started_at), error = 'stopped before the end' WHERE status = 'running'`.execute(db);
    await work({ db, signal: AbortSignal.any([stop, lost.signal]), failed: false });
    return true;
  } finally {
    await db.destroy();
  }
}
