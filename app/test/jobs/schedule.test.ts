// A pass of the service on a real database, with parts that only write their rows.
import { beforeEach, expect, test, vi } from "vitest";
import { alone, type Context } from "@/jobs/context.ts";
import { due, WORK, type Name } from "@/jobs/due.ts";
import { readFacts } from "@/jobs/facts.ts";
import type { Part } from "@/jobs/parts.ts";
import { record, type Job } from "@/jobs/record.ts";
import { pass } from "@/jobs/schedule.ts";
import { db, sql } from "@/server/db.ts";
import { work } from "@/server/health/lines.ts";
import { asOwner, version } from "../server/cards.ts";
import { newPerson } from "./prices/people.ts";
import { day, forgetDays, saveDay } from "./prices/saved.ts";

const log = vi.spyOn(console, "log").mockImplementation(() => {});
const running = new AbortController().signal;
const run = (text: string, values: unknown[] = []) => asOwner((owner) => owner.query(text, values));
/** Rows that ended some hours ago: ["cards scryfall", 30] or ["cards tcgdex", 2, "failed"]. */
async function history(...rows: [name: string, hoursAgo: number, status?: string][]) {
  for (const [name, hours, status = "ok"] of rows) {
    const [job, source] = name.split(" ");
    await run(
      `INSERT INTO ingest.sync_run (job, source_id, status, started_at, finished_at)
       SELECT $1, (SELECT source_id FROM ingest.source WHERE code = $2), $3, t, t FROM (SELECT now() - $4::numeric * interval '1 hour' AS t) d`, [job, source, status, String(hours)]);
  }
}

let calls: string[] = [];
beforeEach(async () => {
  calls = [];
  log.mockClear();
  await forgetDays();
  await run("TRUNCATE ingest.sync_run, market.product_ref");
  await run("UPDATE portfolio.app_user SET value_due_from = current_date, value_running_from = NULL");
  for (const [code, words] of [["fin 116", "foil"], ["MEW 037", "reverse"]] as const) {
    await run("INSERT INTO market.product_ref (source_id, external_id, variant_id) SELECT source_id, '7', $1 FROM ingest.source WHERE code = 'cardmarket'", [(await version(code, words)).variantId]);
  }
});

/** Notes that it was called and writes its rows, one for each word, like the prices, or one without words. */
function part(name: Name, work: (context: Context) => Promise<void> = async () => {}): Part {
  const [job, source] = name.split(" ") as [Job, string?];
  return async (context, words) => {
    calls.push([name, ...words].join(" "));
    for (const word of words.length > 0 ? words : [null]) {
      const [version, game] = (word?.split("/") ?? []) as [string?, "magic"?];
      await record(context, { job, source, version, game }, () => work(context));
    }
  };
}
/** In another order than the one of the work. */
const every = (rest: Partial<Record<Name, Part>> = {}) => ({ ...Object.fromEntries([...WORK].reverse().map((name) => [name, part(name)])), ...rest }) as Record<string, Part>;
async function now(parts: Record<string, Part>, stop = running) {
  let failed = false;
  await alone(stop, async (context) => {
    await pass(context, parts, false);
    failed = context.failed;
  });
  return failed;
}

test("does what is due in the order of the work, and then nothing is due", async () => {
  await saveDay("magic", 1, {});
  await saveDay("pokemon", 0, {});
  await saveDay("magic", 0, {});
  await history(["cards scryfall", 200], ["cards yugipedia", 200]); // the first import of Pokemon and the one of the Italian names are not there yet
  expect(await now(every())).toBe(false);
  expect(calls).toEqual(["sets scryfall", "cards yugipedia", "rates ecb", `prices cardmarket ${day(1)}/magic ${day()}/magic`, "value", "alerts", "notices", "cleanup"]);
  calls = [];
  await now(every());
  expect(calls).toEqual([]);

  // a file that arrives later, and what reads it
  await history(["cards tcgdex", 0]);
  await now(every({ "sets tcgdex": async () => {} }));
  expect(calls).toEqual([`prices cardmarket ${day()}/pokemon`, "value", "alerts"]);
});

test("a part that fails does not stop the others, also when the error is outside every row", async () => {
  await history(["cards scryfall", 200], ["cards tcgdex", 200]);
  const broken = { "sets scryfall": part("sets scryfall", () => Promise.reject(new Error("it does not answer"))), "rates ecb": () => Promise.reject(new Error("a mistake")) };
  expect(await now(every(broken))).toBe(true);
  expect(calls).toEqual(["sets tcgdex", "sets scryfall", "value", "alerts", "notices", "cleanup"]);
  expect(log.mock.calls.map(([line]) => JSON.parse(line as string) as object)).toContainEqual({ at: expect.any(String), part: "rates ecb", result: "failed", error: "Error: a mistake" });
  calls = [];
  expect(await now(every())).toBe(false); // who asks does not wait an hour
  expect(calls).toEqual(["sets scryfall", "rates ecb", "value", "notices"]);
});

test("after a stop no other part starts", async () => {
  const stop = new AbortController();
  await expect(now(every({ value: part("value", async () => stop.abort(new Error("stopped before the end"))) }), stop.signal)).rejects.toThrow("stopped before the end");
  expect(calls).toEqual(["rates ecb", "value"]);
});

test("days of the past are due when somebody has some, ten minutes after their last change", async () => {
  const pastDays = async () => (await readFacts(db)).pastDays;
  const { userId } = await newPerson();
  expect(await pastDays()).toBe(false);
  await run("UPDATE portfolio.app_user SET value_due_from = current_date - 1 WHERE user_id = $1", [userId]);
  expect(await pastDays()).toBe(true);
  const change = (minutes: number) => run("INSERT INTO portfolio.change (user_id, change_id, operation, made_at) VALUES ($1, gen_random_uuid(), 'copies.add', now() - $2::int * interval '1 minute')", [userId, minutes]);
  await change(11);
  expect(await pastDays()).toBe(true);
  await change(9);
  expect(await pastDays()).toBe(false);
  await run("DELETE FROM portfolio.change WHERE user_id = $1", [userId]);
  await run("UPDATE portfolio.app_user SET value_due_from = current_date, value_running_from = current_date - 3 WHERE user_id = $1", [userId]); // a refresh that was stopped halfway
  expect(await pastDays()).toBe(true);
});

test("the service tries again exactly what the bell counts as failing", async () => {
  process.env.DAILY_TIME = new Date(Date.now() + 12 * 3_600_000).toTimeString().slice(0, 5); // no new day starts during the test
  let x = 11;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  for (let i = 0; i < 60; i++) {
    await run("TRUNCATE ingest.sync_run");
    const jobs = ["sets scryfall", "cards scryfall", "migrations scryfall", "value"];
    // Everything worked long ago, and what is not a failure was done a moment ago: only a failure can make them due.
    await history(...jobs.map((name) => [name, 300] as [string, number]));
    const rows = Array.from({ length: 1 + below(9) }, (_, n): [string, number, string] => [jobs[below(4)]!, 0.09 - n * 0.01, below(5) < 3 ? "failed" : "ok"]);
    if (!rows.some(([name, , status]) => name === "sets scryfall" && status === "ok")) rows.unshift(["sets scryfall", 0.1, "ok"]);
    if (!rows.some(([name, , status]) => name === "value" && status === "ok")) rows.unshift(["value", 0.1, "ok"]);
    await history(...rows);
    const facts = await readFacts(db);
    const { rows: failing } = await sql<{ name: Name }>`
      WITH ${work} SELECT DISTINCT CASE WHEN source_id IS NULL THEN job ELSE 'sets scryfall' END AS name FROM work WHERE fails`.execute(db);
    expect((["sets scryfall", "value"] as Name[]).filter((name) => due(name, facts, false)), JSON.stringify(rows)).toEqual(failing.map(({ name }) => name).sort());
  }
});
