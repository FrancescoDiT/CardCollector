// The log of the programs, ingest.sync_run: one row for each part of the work, also when it fails.
import { sql, type Reader } from "@/server/db.ts";
import { line } from "@/server/operation.ts";
import type { Context } from "./context.ts";
import type { Game } from "./prices/files.ts";
import { sourceId } from "./sql.ts";

export type Job = "sets" | "cards" | "prices" | "rates" | "migrations" | "value" | "alerts" | "notices" | "cleanup";
/** Numbers, names, lists of what was left out. */
export type Stats = Record<string, unknown>;

type What = {
  job: Job;
  /** The code in `ingest.source`. Only `value`, `alerts`, `notices` and `cleanup` have none. */
  source?: string;
  /** What was read: the version of a file, the day of the prices. */
  version?: string;
  /** Whose prices. It is in `stats` as soon as the row is open: a program that is killed closes nothing, and its row would be a failure of no game, for ever. */
  game?: Game;
};

/** The row that is open. */
export type Run = {
  id: string;
  /** Goes in `stats` at the end, over what the work itself has written there meanwhile. */
  stats: Stats;
  /** For a version that is known only after the start. */
  version: string | null;
  /** The work is saved, but something is missing: the row ends as `partial`, with this reason. */
  partial: (reason: string) => void;
};

export type Ended = { status: "ok" | "partial" | "failed"; error: string | null };

/** What the log says of an error. */
export const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Opens a row, does the work and closes the row. An error never comes out of here: it closes the row as `failed` with its message, so the next part goes on.
 * The row is opened and closed outside the transactions of the work, so it stays also when they are taken back.
 */
export async function record(context: Context, { job, source, version, game }: What, work: (run: Run) => Promise<void>): Promise<Ended> {
  const { db, signal } = context;
  const start = performance.now();
  const stats: Stats = game === undefined ? {} : { game };
  const { rows: [row] } = await sql<{ id: string }>`
    INSERT INTO ingest.sync_run (job, source_id, source_version, stats) VALUES (${job}, ${source === undefined ? null : sourceId(source)}, ${version ?? null}, ${JSON.stringify(stats)}::jsonb)
    RETURNING sync_run_id::text AS id`.execute(db);
  const missing: string[] = [];
  const run: Run = { id: row!.id, stats, version: version ?? null, partial: (reason) => void missing.push(reason) };
  let ended: Ended;
  try {
    signal.throwIfAborted();
    await work(run);
    ended = missing.length > 0 ? { status: "partial", error: missing.join("; ") } : { status: "ok", error: null };
  } catch (error) {
    ended = { status: "failed", error: reasonOf(error) };
    context.failed = true;
  }
  line({ job, source: source ?? null, ms: Math.round(performance.now() - start), result: ended.status, ...(ended.error !== null && { error: ended.error }), stats: run.stats });
  // The clock of a server can be put back while a short work is done, and an end before its start is refused.
  await sql`
    UPDATE ingest.sync_run SET status = ${ended.status}, error = ${ended.error}, finished_at = greatest(clock_timestamp(), started_at), source_version = ${run.version}, stats = stats || ${JSON.stringify(run.stats)}::jsonb
     WHERE sync_run_id = ${run.id}`.execute(db);
  return ended;
}

/** For a row inside another one: the outer one fails too. `record(…sets…, (sets) => orFail(record(…cards…, (cards) => …)))` */
export async function orFail(inner: Promise<Ended>): Promise<Ended> {
  const ended = await inner;
  if (ended.status === "failed") throw new Error(ended.error!);
  return ended;
}

/** Writes a row that is already closed, for a work that waits for a person and so cannot leave one open. */
export async function recordEnded(db: Reader, { job, source, version }: What, { status, error }: Ended, stats: Stats = {}): Promise<void> {
  await sql`
    INSERT INTO ingest.sync_run (job, source_id, source_version, status, error, stats, finished_at)
    VALUES (${job}, ${source === undefined ? null : sourceId(source)}, ${version ?? null}, ${status}, ${error}, ${JSON.stringify(stats)}::jsonb, now())`.execute(db);
  line({ job, source: source ?? null, result: status, ...(error !== null && { error }), stats });
}

/** The words of the search, after the COMMIT of an import (04, import rule 10). When it fails the import stays, and the next one puts the search right. */
export async function refreshSearch({ db }: Context, run: Pick<Run, "stats" | "partial">): Promise<void> {
  try {
    const { rows: [search] } = await sql<{ lines: number }>`SELECT catalog.refresh_search() AS lines`.execute(db);
    run.stats.search = search!.lines;
  } catch (error) {
    run.partial(`the words of the search: ${reasonOf(error)}`);
  }
}
