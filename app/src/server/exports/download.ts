// A long file, read and written at the same time, so it never is in memory as a whole (WU-52, step 11).
import "server-only";
import type { RawBuilder } from "kysely";
import { db, sql, type Reader } from "../db.ts";
import { line } from "../operation.ts";
import { gameIds } from "../sql/games.ts";
import type { Subject } from "../subject.ts";

const AT_ONCE = 500;
/** How long somebody can stop reading, for example on a phone without a signal. Then the file is cut, and the connection goes back to the others. */
const PATIENCE = 5 * 60_000;

/** The rows of a query, some at a time. One query after the other: they share the name of the cursor. */
export async function* inParts<Row>(q: Reader, query: RawBuilder<Row>): AsyncGenerator<Row[], void> {
  await sql`DECLARE part NO SCROLL CURSOR FOR ${query}`.execute(q);
  for (let size = AT_ONCE; size === AT_ONCE;) {
    const { rows } = await sql<Row>`FETCH ${sql.lit(AT_ONCE)} FROM part`.execute(q);
    size = rows.length;
    yield rows;
  }
  await sql`CLOSE part`.execute(q);
}

/**
 * Each download keeps one of the 10 connections of the app until it ends. So there is one for the rows of each person, and three in all: ten slow ones would stop
 * every page. The locks go away with the transaction. 9 is for the downloads: 7 is of the value of each day and 8 of the jobs.
 */
const mayStart = ({ userId }: Subject) => sql<{ free: boolean }>`
  SELECT CASE WHEN NOT pg_try_advisory_xact_lock(9, ${userId}::integer) THEN false
              WHEN pg_try_advisory_xact_lock(9, -1) THEN true
              WHEN pg_try_advisory_xact_lock(9, -2) THEN true
              ELSE pg_try_advisory_xact_lock(9, -3) END AS free`;

/** The name of the file without its ending, the day of who asks, and the signal of the request. */
export type Asked = { name: string; day: string; signal: AbortSignal };
/** The type of the file with its ending. */
type FileType = { type: string; ending: string };

/** The answer with the file, all of one moment. Null when another download has to end first. */
export async function download(owner: Subject, asked: Asked, { type, ending }: FileType, write: (q: Reader) => AsyncGenerator<string, void>): Promise<Response | null> {
  const { signal } = asked;
  const name = `${asked.name}.${ending}`;
  await gameIds(); // read once and kept. Inside, the first time, it would wait for a second connection
  const trx = await db.startTransaction().setIsolationLevel("repeatable read").setAccessMode("read only").execute();
  // It ends with the request, however that ends. A `finally` in the generator is not enough: nobody opens the stream of a person who has already left.
  let ended: Promise<void> | undefined;
  const end = () => (ended ??= trx.rollback().execute().catch(() => {})); // it fails only without a connection, and then nothing is open
  signal.addEventListener("abort", end, { once: true });
  try {
    if (signal.aborted) await end();
    const { rows: [may] } = await mayStart(owner).execute(trx);
    if (!may!.free) {
      await end();
      return null;
    }
    // PostgreSQL waits a little more than the app: a transaction that it stops itself would still count in the pool. And all the rows are needed, not only the first ones
    await sql`SELECT set_config('idle_in_transaction_session_timeout', '6min', true), set_config('cursor_tuple_fraction', '1', true)`.execute(trx);
    const texts = write(trx);
    const first = await texts.next(); // before the answer, so an error at the start is still an error
    return new Response(streamOf(name, first, texts, end), { headers: { "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${name}"` } });
  } catch (error) {
    await end();
    if (signal.aborted) return null; // nobody hears the answer
    throw error;
  }
}

function streamOf(name: string, first: IteratorResult<string, void>, texts: AsyncGenerator<string, void>, end: () => Promise<void>) {
  const encoder = new TextEncoder();
  let waiting: NodeJS.Timeout | undefined;
  let next: IteratorResult<string, void> | null = first;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      clearTimeout(waiting);
      try {
        const { done, value } = next ?? (await texts.next());
        next = null;
        if (!done) {
          waiting = setTimeout(end, PATIENCE).unref();
          return controller.enqueue(encoder.encode(value));
        }
        await end();
        controller.close();
      } catch (error) {
        // The connection is cut, so the browser knows that the file is not whole
        await end();
        line({ file: name, result: "interrupted", error: String(error) });
        throw error;
      }
    },
    cancel: end,
  });
}
