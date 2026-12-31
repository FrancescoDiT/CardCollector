// How long the wishlist, the alerts and the duplicates take, with 2,800 wishes, 200 alerts and 10,000 kinds of owned copies. The limits are in "Speed" of
// 01-architecture.md: 200 ms for a page, 100 ms for a change.
import { beforeAll, expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import { self } from "@/server/subject.ts";
import * as trades from "@/server/trades/trades.ts";
import { pricesReached, unreadPrices } from "@/server/wishes/reached.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import { asOwner } from "./cards.ts";
import { call, done, mario } from "./help.ts";
import { quick, quickAndBack } from "./times.ts";
import { cents, copiesIn, everyPage, expected } from "./trades.help.ts";

const [READING, WRITING] = [200, 100];
let printingId: string;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { userId } = mario;
  // One card in seven has two wishes, half of them ask for a version, some were reached in the last weeks.
  await sql`
    INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id, lang_code, max_price, currency, collection_id, note, added_at, triggered_on, triggered_price, read_at)
    SELECT ${userId}, v.printing_id, CASE WHEN n % 2 = 0 THEN v.variant_id END, (ARRAY['it','en',NULL])[1 + n % 3], CASE WHEN n % 4 > 0 THEN 1 + n % 60 END, CASE WHEN n % 4 > 0 THEN 'EUR' END,
           CASE WHEN n % 5 = 0 THEN (SELECT min(collection_id) FROM portfolio.collection WHERE user_id = ${userId}) END, CASE WHEN n % 9 = 0 THEN 'A note' END, now() - n * interval '1 minute',
           CASE WHEN n % 20 = 1 THEN current_date - n % 40 END, CASE WHEN n % 20 = 1 THEN 1 END, CASE WHEN n % 40 = 1 THEN now() END
      FROM (SELECT v.*, row_number() OVER (ORDER BY md5(variant_id::text))::int AS n FROM (SELECT DISTINCT ON (printing_id) * FROM catalog.printing_variant ORDER BY printing_id, variant_id DESC) v) v,
           generate_series(1, CASE WHEN n % 7 = 0 THEN 2 ELSE 1 END) WHERE n <= 2450`.execute(db);
  await sql`
    INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency, is_active, triggered_on, triggered_price)
    SELECT ${userId}, variant_id, CASE n % 2 WHEN 0 THEN 'above' ELSE 'below' END, 1 + n % 30, CASE n % 3 WHEN 0 THEN 'USD' ELSE 'EUR' END, n % 5 > 0,
           CASE n % 10 WHEN 0 THEN current_date - n % 35 END, CASE n % 10 WHEN 0 THEN 5 END
      FROM (SELECT variant_id, row_number() OVER (ORDER BY md5(variant_id::text))::int AS n FROM market.price_current GROUP BY variant_id) x WHERE n <= 200`.execute(db);
  await asOwner((owner) => owner.query("ANALYZE portfolio.wishlist_item, portfolio.price_alert"));
  printingId = (await sql<{ id: string }>`SELECT printing_id::text AS id FROM market.price_current JOIN catalog.printing_variant USING (variant_id) LIMIT 1`.execute(db)).rows[0]!.id;
}, 120_000);

const readings: [string, () => Promise<unknown>][] = [
  ...(["added", "limit", "price", "name"] as const).map((order): [string, () => Promise<unknown>] => [`2,800 wishes by ${order}`, async () => done(await wishes.list(mario, { order }))]),
  ["the last page of the wishes", async () => done(await wishes.list(mario, { page: 47 }))],
  ["the wishes for one card", async () => done(await wishes.list(mario, { printingId }))],
  ["the wishes of one game", async () => done(await wishes.list(mario, { game: "magic" }))],
  ["what 2,800 wishes cost", async () => done(await wishes.totals(mario, {}))],
  ["the numbers of the tabs", async () => done(await wishes.counts(mario, { game: "magic" }))],
  ["200 alerts", async () => done(await wishes.alerts(mario, {}))],
  ["the window of an alert", async () => done(await wishes.alertForm(mario, { printingId }))],
  ["the prices that were reached", () => pricesReached(self(mario), mario, null)],
  ["how many of them are unread", () => unreadPrices(self(mario), mario, null)],
  ["the summary of the duplicates", async () => done(await trades.summary(mario, {}))],
  ["the duplicates", async () => done(await trades.list(mario, {}))],
  ["the duplicates of one game", async () => done(await trades.list(mario, { game: "magic" }))],
  ["the duplicates in one language", async () => done(await trades.list(mario, { lang: "it" }))],
  ["the versions left out", async () => done(await trades.leftOut(mario, {}))],
  ["the text of 5,000 lines", async () => done(await trades.text(mario, {}))],
];
test.each(readings)("%s", (name, read) => quick(READING, name, read));

const newest = async (count: number) =>
  (await sql<{ id: string }>`SELECT wishlist_item_id::text AS id FROM portfolio.wishlist_item WHERE user_id = ${mario.userId} ORDER BY added_at DESC LIMIT ${count}`.execute(db)).rows.map(({ id }) => id);
type Answer = Parameters<typeof done<unknown>>[0];
const writings: [string, () => Promise<Answer>][] = [
  ["three more wishes", () => wishes.add(mario, call({ printingId, copies: 3 }))],
  ["one more wish", async () => wishes.oneMore(mario, call({ wishId: (await newest(1))[0]! }))],
  ["500 wishes removed", async () => wishes.remove(mario, call({ wishIds: await newest(500) }))],
  ["an alert removed", async () => wishes.removeAlert(mario, call({ alertId: done(await wishes.alerts(mario, {})).data.items[0]!.alertId }))],
];
test.each(writings)("%s, and back", (name, write) => quickAndBack(WRITING, name, write));

test("the duplicates are the ones of the documents, and list, summary and text agree", { timeout: 120_000 }, async () => {
  const [rows, { value, versions }] = [await everyPage(mario), done(await trades.summary(mario, {})).data];
  expect(copiesIn(rows)).toEqual(await expected(mario, 1)); // the other numbers of copies to keep are in trades.test.ts
  expect(rows).toHaveLength(versions);
  expect(rows.flatMap(({ offers }) => offers).reduce((sum, { copies }) => sum + copies, 0)).toBe(value.priced + value.unpriced);
  expect(Math.abs(rows.reduce((sum, row) => sum + cents(row.value), 0) - cents(value.value))).toBeLessThanOrEqual(versions);
  // The text stops, and says how many lines are missing.
  const lines = rows.flatMap(({ offers }) => offers).length;
  const { sets, left } = done(await trades.text(mario, {})).data;
  expect(sets.flatMap((set) => set.lines)).toHaveLength(Math.min(5000, lines));
  expect(left).toBe(Math.max(0, lines - 5000));
  expect(lines).toBeGreaterThan(5000);
});
