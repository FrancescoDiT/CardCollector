// The pool of the app, and what its role cannot do.
import { expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import { asOwner } from "./cards.ts";

test("a statement, a wait and an idle transaction have a limit", async () => {
  const { rows } = await sql`SELECT name, setting || unit AS value FROM pg_settings WHERE name IN ('statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout') ORDER BY 1`.execute(db);
  expect(rows).toEqual([
    { name: "idle_in_transaction_session_timeout", value: "30000ms" }, { name: "lock_timeout", value: "10000ms" }, { name: "statement_timeout", value: "15000ms" },
  ]);
  // The connection of a statement that was stopped goes back in the pool, and is used again.
  const stopped = db.connection().execute(async (one) => {
    await sql`SET statement_timeout = '50ms'`.execute(one);
    await sql`SELECT pg_sleep(5)`.execute(one).finally(() => sql`RESET statement_timeout`.execute(one));
  });
  await expect(stopped).rejects.toMatchObject({ code: "57014" });
  expect((await sql`SELECT 1 AS one`.execute(db)).rows).toEqual([{ one: 1 }]);
});

test("answers again after the database has closed every connection", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await Promise.all([1, 2, 3].map(() => sql`SELECT pg_sleep(0.05)`.execute(db)));
  await asOwner((owner) => owner.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND usename = 'cardcollector_app'"));
  await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(3));
  expect(JSON.parse(log.mock.calls[0]![0] as string)).toMatchObject({ database: "connection lost" });
  log.mockRestore();
  expect((await sql`SELECT 1 AS one`.execute(db)).rows).toEqual([{ one: 1 }]);
});

test("the app cannot change the tables, write in the catalogue or refresh its search", async () => {
  const refused = { code: "42501" };
  for (const schema of ["public", "portfolio", "auth"]) await expect(sql`CREATE TABLE ${sql.id(schema, "trial")} (id int)`.execute(db)).rejects.toMatchObject(refused);
  for (const table of ["catalog.card", "market.price_current", "ingest.sync_run"]) await expect(sql`DELETE FROM ${sql.table(table)}`.execute(db)).rejects.toMatchObject(refused);
  await expect(sql`SELECT catalog.refresh_search()`.execute(db)).rejects.toMatchObject(refused);
});
