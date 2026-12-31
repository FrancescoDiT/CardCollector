// The connection of the programs and the rows that they leave in the log.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { alone, type Context } from "@/jobs/context.ts";
import { orFail, record, recordEnded, refreshSearch } from "@/jobs/record.ts";
import { db, sql } from "@/server/db.ts";
import { asOwner } from "../server/cards.ts";

const running = new AbortController().signal;
const rows = async () =>
  (await sql<Record<string, unknown>>`
    SELECT r.job, s.code AS source, r.status, r.error, r.source_version AS version, r.stats, r.finished_at >= r.started_at AS closed
      FROM ingest.sync_run r LEFT JOIN ingest.source s USING (source_id) ORDER BY sync_run_id`.execute(db)).rows;

const log = vi.spyOn(console, "log");
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => sql`DELETE FROM ingest.sync_run`.execute(db));
const lines = () => log.mock.calls.map(([text]) => JSON.parse(text as string) as object);

test("a row says how the work ended, and an error does not stop the next part", async () => {
  let failed;
  await alone(running, async (context) => {
    expect(await record(context, { job: "rates", source: "ecb" }, async (run) => void Object.assign(run, { stats: { days: 3 }, version: "2026-12-25" }))).toEqual({ status: "ok", error: null });
    await record(context, { job: "prices", source: "cardmarket", version: "2026-12-24" }, async ({ partial }) => {
      partial("no list of the cards");
      partial("a file cut in the middle");
    });
    expect(context.failed).toBe(false);
    await record(context, { job: "sets", source: "tcgdex" }, async (run) => {
      run.stats.sets = 1;
      throw new Error("it does not answer");
    });
    await record(context, { job: "value" }, async () => {});
    failed = context.failed;
  });
  expect(failed).toBe(true);
  const row = { version: null, error: null, stats: {}, closed: true };
  expect(await rows()).toEqual([
    { ...row, job: "rates", source: "ecb", status: "ok", version: "2026-12-25", stats: { days: 3 } },
    { ...row, job: "prices", source: "cardmarket", status: "partial", version: "2026-12-24", error: "no list of the cards; a file cut in the middle" },
    { ...row, job: "sets", source: "tcgdex", status: "failed", error: "it does not answer", stats: { sets: 1 } },
    { ...row, job: "value", source: null, status: "ok" },
  ]);
  const line = { at: expect.any(String), ms: expect.any(Number) };
  expect(lines()[0]).toEqual({ ...line, job: "rates", source: "ecb", result: "ok", stats: { days: 3 } });
  expect(lines()[2]).toEqual({ ...line, job: "sets", source: "tcgdex", result: "failed", error: "it does not answer", stats: { sets: 1 } });
});

test("the counts are added to what the work has written in its own row, also inside a transaction that stays", async () => {
  await alone(running, async (context) => {
    await record(context, { job: "cards", source: "tcgdex" }, async (run) => {
      for (const set of ["base1", "me06"]) {
        await context.db.transaction().execute((trx) =>
          sql`UPDATE ingest.sync_run SET stats = jsonb_set(stats, '{sets_read}', coalesce(stats -> 'sets_read', '[]') || to_jsonb(${set}::text)) WHERE sync_run_id = ${run.id}`.execute(trx));
      }
      run.stats.cards = 243;
    });
  });
  expect(await rows()).toMatchObject([{ status: "ok", stats: { sets_read: ["base1", "me06"], cards: 243 } }]);
});

test("the game is in the row from the start, because a program that is killed closes nothing", async () => {
  await alone(running, async (context) => {
    await record(context, { job: "prices", source: "cardmarket", version: "2026-12-24", game: "magic" }, async (run) => {
      expect(await rows()).toMatchObject([{ status: "running", version: "2026-12-24", stats: { game: "magic" } }]);
      run.stats.prices = 7;
    });
  });
  expect(await rows()).toMatchObject([{ status: "ok", stats: { game: "magic", prices: 7 } }]);
});

test("two rows for one import fail together, with the same reason", async () => {
  await alone(running, async (context) => {
    await record(context, { job: "sets", source: "ygoprodeck" }, async () => {
      await orFail(record(context, { job: "cards", source: "ygoprodeck" }, () => context.db.transaction().execute(async (trx) => {
        await sql`DELETE FROM market.exchange_rate`.execute(trx);
        throw new Error("a card without a name");
      })));
    });
  });
  expect(await rows()).toMatchObject([{ job: "sets", status: "failed", error: "a card without a name" }, { job: "cards", status: "failed", error: "a card without a name" }]);
  expect((await sql`SELECT 1 FROM market.exchange_rate LIMIT 1`.execute(db)).rows).toHaveLength(1);
});

test("the words of the search: their number, or a reason when only they are missing", async () => {
  const search = (context: Context) => record(context, { job: "cards", source: "scryfall" }, (run) => refreshSearch(context, run));
  await alone(running, search);
  await asOwner((owner) => owner.query("REVOKE EXECUTE ON FUNCTION catalog.refresh_search() FROM cardcollector_jobs"));
  await alone(running, search);
  expect(await rows()).toMatchObject([{ status: "ok", stats: { search: 0 } }, { status: "partial", error: expect.stringMatching(/^the words of the search: permission denied/) }]);
});

test("a row that is written already closed", async () => {
  await recordEnded(db, { job: "sets", source: "ygojson", version: "abc" }, { status: "ok", error: null }, { sets: 2 });
  expect(await rows()).toMatchObject([{ job: "sets", source: "ygojson", version: "abc", status: "ok", stats: { sets: 2 }, closed: true }]);
});

test("one program at a time, and it closes the rows of one that was stopped", async () => {
  await sql`INSERT INTO ingest.sync_run (job, stats) VALUES ('value', '{"people": 1}')`.execute(db);
  let second: boolean | undefined;
  const first = await alone(running, async ({ db: own }) => {
    second = await alone(running, () => Promise.reject(new Error("it must not start")));
    const { rows: [limits] } = await sql`SELECT current_setting('statement_timeout') AS statement, current_setting('idle_in_transaction_session_timeout') AS idle, current_setting('client_connection_check_interval') AS check`.execute(own);
    expect(limits).toEqual({ statement: "0", idle: "0", check: "1s" });
  });
  expect([first, second]).toEqual([true, false]);
  expect(await rows()).toMatchObject([{ status: "failed", error: "stopped before the end", stats: { people: 1 }, closed: true }]);
  expect(await alone(running, async () => {})).toBe(true); // the lock is free again
});

test("without its connection the program stops, because the lock is gone with it", async () => {
  let reason: unknown;
  const work = alone(running, async (context) => {
    await record(context, { job: "value" }, async () => {
      const { rows: [me] } = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(context.db);
      await asOwner((owner) => owner.query("SELECT pg_terminate_backend($1)", [me!.pid]));
      await vi.waitFor(() => expect(context.signal.aborted).toBe(true));
      reason = context.signal.reason;
      await sql`SELECT 1`.execute(context.db);
    });
  });
  await expect(work).rejects.toThrow();
  expect(reason).toMatchObject({ message: "the connection to the database was lost" });
  expect(await rows()).toMatchObject([{ status: "running" }]);
});
