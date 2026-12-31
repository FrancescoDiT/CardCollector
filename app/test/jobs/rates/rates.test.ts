// The rates of the European Central Bank (WU-11, step 7): which days are asked for, and what is written.
import { beforeEach, expect, test } from "vitest";
import { rates } from "@/jobs/rates/rates.ts";
import { db, sql } from "@/server/db.ts";
import { asOwner, version } from "../../server/cards.ts";
import { mario, own } from "../../server/help.ts";
import { rowsOf, run, sourcesAnswer } from "../prices/run.ts";
import { day, forgetDays, saveDay } from "../prices/saved.ts";

const { variantId } = await version("fin 116");
beforeEach(async () => {
  await asOwner((owner) => owner.query("TRUNCATE portfolio.holding, market.exchange_rate, ingest.sync_run CASCADE"));
  await forgetDays();
});

/** As the real answers of Frankfurter on 25 December 2026: only the days with a rate, and the last one before them when there is none. */
const bank = (withRate: string[]) => (address: string) => {
  const { from, to } = Object.fromEntries(new URL(address).searchParams) as { from: string; to: string };
  const inside = withRate.filter((one) => one >= from && one <= to);
  const before = withRate.filter((one) => one < from).at(-1);
  return JSON.stringify((inside.length > 0 || !before ? inside : [before]).map((date) => ({ date, base: "EUR", quote: "USD", rate: 1.07 })));
};
const last = (days: number, except: number[] = []) => Array.from({ length: days + 1 }, (_, i) => days - i).filter((ago) => !except.includes(ago)).map(day);
const saved = async () => (await sql<{ on: string }>`SELECT rate_on::text AS on FROM market.exchange_rate ORDER BY rate_on`.execute(db)).rows.map(({ on }) => on);
const periods = (asked: string[]) => asked.map((address) => new URL(address).searchParams).map((one) => [one.get("quotes"), one.get("from"), one.get("to")]);

test("the first time from ten days before the first price or copy, and then only what is new", async () => {
  await saveDay("magic", 20, { 10: 1 });
  await own(mario, variantId, 1, { daysAgo: 25 });
  let asked = sourcesAnswer(bank(last(60, [0, 1, 35])));
  expect(await run(rates)).toBe(false);
  expect(periods(asked)).toEqual([["USD", day(35), day(0)]]);
  expect(await saved()).toEqual(last(34, [0, 1]));
  expect(await rowsOf("rates")).toEqual([{ status: "ok", error: null, version: day(2), stats: { days: 33 } }]);

  // two days later one is a holiday: the answer is a rate that is there already
  asked = sourcesAnswer(bank(last(60, [0, 1, 35])));
  await run(rates);
  expect([periods(asked), (await rowsOf("rates")).at(-1)!.stats]).toEqual([[["USD", day(1), day(0)]], { days: 0 }]);
  asked = sourcesAnswer(bank(last(60)));
  await run(rates);
  expect([periods(asked), await saved()]).toEqual([[["USD", day(1), day(0)]], last(34)]);
  asked = sourcesAnswer(bank(last(60)));
  await run(rates);
  expect(asked).toEqual([]); // the rate of today is there
});

test("a copy older than the first rate asks for the days before it, down to the first rate of all", async () => {
  await own(mario, variantId, 1, { daysAgo: 5 });
  sourcesAnswer(bank(last(100)));
  await run(rates);
  await own(mario, variantId, 1, { daysAgo: 50 });
  let asked = sourcesAnswer(bank(last(100)));
  await run(rates);
  expect(periods(asked)).toEqual([["USD", day(60), day(16)]]);
  expect(await saved()).toEqual(last(60));

  await sql`INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT holding_id, 1, 'pack', '1993-08-05' FROM portfolio.holding`.execute(db);
  asked = sourcesAnswer(bank(["1999-01-04", "1999-01-05", ...last(100)]));
  await run(rates);
  expect(periods(asked)).toEqual([["USD", "1999-01-04", day(61)]]);
  expect((await saved())[0]).toBe("1999-01-04");
  asked = sourcesAnswer(bank([]));
  await run(rates);
  expect(asked).toEqual([]); // before it there is nothing to ask
});

test("without prices and copies it has the last days, and an answer that is not as expected writes nothing", async () => {
  const asked = sourcesAnswer(() => JSON.stringify([{ date: day(1), base: "EUR", quote: "GBP", rate: 0.8 }]));
  expect(await run(rates)).toBe(true);
  sourcesAnswer(() => 404);
  expect(await run(rates)).toBe(true);
  expect(periods(asked)).toEqual([["USD", day(10), day(0)]]);
  expect(await rowsOf("rates")).toMatchObject([{ status: "failed" }, { status: "failed", error: expect.stringContaining("answered 404") }]);
  expect(await saved()).toEqual([]);
});
