// What a card was worth on a past day, from the database and from the saved files (WU-45, step 2), and the first day that the charts still wait for (step 12).
import { beforeEach, expect, test, vi } from "vitest";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import { day, forgetDays, saveDay } from "../jobs/prices/saved.ts";
import { asOwner, version, type Version } from "./cards.ts";
import { add } from "./copies.help.ts";
import { done, mario, newPerson } from "./help.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

const bolt = { normal: await version("fin 116", "normal"), foil: await version("fin 116", "foil"), etched: await version("fin 116", "etched") };
const vulpix = { normal: await version("MEW 037", "normal"), reverse: await version("MEW 037", "reverse"), ball: await version("MEW 037", "reverse masterball") };
const link = (externalId: string, ...cards: Version[]) =>
  asOwner((owner) => owner.query("INSERT INTO market.product_ref (source_id, external_id, variant_id) SELECT source_id, $1, unnest($2::bigint[]) FROM ingest.source WHERE code = 'cardmarket'",
    [externalId, cards.map(({ variantId }) => variantId)]));
const history = (card: Version, daysAgo: number, euros: number) =>
  asOwner((owner) => owner.query(`INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, metric, reference_price)
    SELECT $1, source_id, current_date - $2::int, 'EUR', 'trend', $3 FROM ingest.source WHERE code = 'cardmarket'`, [card.variantId, daysAgo, euros]));
/** The price and its day for each of these versions. */
async function pricesOf(cards: Record<string, Version>, on: string, who = mario) {
  const { prices } = done(await copies.dayPrices(who, { printingId: Object.values(cards)[0]!.printingId, day: on })).data;
  expect(prices).toHaveLength(Object.keys(cards).length);
  return Object.fromEntries(Object.entries(cards).map(([name, { variantId }]) => {
    const { price, day } = prices.find((one) => one.variantId === variantId)!;
    return [name, price === null && day === null ? null : [price, day]];
  }));
}

beforeEach(async () => {
  await forgetDays();
  await asOwner(async (owner) => {
    await owner.query("DELETE FROM market.price_history");
    await owner.query("DELETE FROM market.product_ref");
  });
  await link("10", ...Object.values(bolt));
  await link("20", vulpix.normal, vulpix.reverse);
});

test("from the database for a version that somebody owned, from the file for the others", async () => {
  await history(bolt.normal, 5, 7);
  await history(bolt.normal, 9, 6);
  await saveDay("magic", 5, { 10: [1, 2] });
  expect(await pricesOf(bolt, day(5))).toEqual({ normal: ["7.00", day(5)], foil: ["2.00", day(5)], etched: null });
  // Of a day without a row and without a file: the one before, each with its own day
  expect(await pricesOf(bolt, day(3))).toEqual({ normal: ["7.00", day(5)], foil: ["2.00", day(5)], etched: null });
  expect(await pricesOf(bolt, day(6))).toEqual({ normal: ["6.00", day(9)], foil: null, etched: null });
});

test("from the column of the finish, also for another game", async () => {
  await saveDay("pokemon", 2, { 20: [3, 4] });
  await saveDay("magic", 1, { 20: [8, 9] });
  expect(await pricesOf(vulpix, day(1))).toEqual({ normal: ["3.00", day(2)], reverse: ["4.00", day(2)], ball: null });
});

test("never before the first file, before the release, after today or after sixty days", async () => {
  await saveDay("magic", 70, { 10: [1, 2] });
  await history(bolt.foil, 70, 5);
  const none = { normal: null, foil: null, etched: null };
  expect(await pricesOf(bolt, day(71))).toEqual(none);
  expect(await pricesOf(bolt, day(11))).toEqual({ normal: ["1.00", day(70)], foil: ["5.00", day(70)], etched: null });
  expect(await pricesOf(bolt, day(10))).toEqual(none);
  expect(await pricesOf(bolt, day(-1))).toEqual(none);
  const ring = { normal: await version("hob 247", "normal"), foil: await version("hob 247", "foil") }; // in twelve days
  await link("11", ring.normal);
  await saveDay("magic", 0, { 11: 60 });
  expect(await pricesOf(ring, day(0))).toEqual({ normal: null, foil: null });
  await asOwner((owner) => owner.query("UPDATE catalog.printing SET released_on = current_date - 1 WHERE printing_id = $1", [ring.normal.printingId]));
  expect(await pricesOf(ring, day(0))).toEqual({ normal: ["60.00", day(0)], foil: null });
});

test("a file that is cut, or without its columns, counts as missing", async () => {
  for (let i = 1; i <= 12; i++) await saveDay("magic", 12 - i, { 10: [i, i + 20] }, i === 6 ? "cut" : undefined);
  expect((await pricesOf(bolt, day(6))).normal).toEqual(["5.00", day(7)]);
  expect((await pricesOf(bolt, day(5))).normal).toEqual(["7.00", day(5)]);
  await saveDay("magic", 6, { 10: [6, 26] }, "renamed");
  expect((await pricesOf(bolt, day(6))).foil).toEqual(["25.00", day(7)]);
  await forgetDays();
  await saveDay("magic", 6, { 10: [6, 26] }, "empty");
  expect((await pricesOf(bolt, day(6))).normal).toBeNull();
});

test("in the currency of the person, with the rate of that day", async () => {
  await history(bolt.normal, 40, 10);
  await saveDay("magic", 40, { 10: [1, 20] });
  const { rows: [rate] } = await sql<{ normal: string; foil: string }>`
    SELECT round(10 * rate, 2)::text AS normal, round(20 * rate, 2)::text AS foil FROM market.exchange_rate WHERE rate_on = ${day(38)} AND quote = 'USD'`.execute(db);
  expect(await pricesOf(bolt, day(38), { ...mario, currency: "USD" })).toMatchObject({ normal: [rate!.normal, day(40)], foil: [rate!.foil, day(40)] });
});

test("nothing for a link to something that is not a single card, which has never had a price", async () => {
  await saveDay("magic", 1, { 10: [90, 95] });
  await asOwner((owner) => owner.query("DELETE FROM market.price_current WHERE variant_id = $1", [bolt.foil.variantId]));
  expect(await pricesOf(bolt, day(1))).toEqual({ normal: ["90.00", day(1)], foil: null, etched: null });
});

test("the charts wait for the day of an older addition, until the daily program has worked", async () => {
  const [who, { variantId }] = [await newPerson(), bolt.normal];
  const waiting = async () => done(await copies.history(who, {})).data.waitingFrom;
  expect(await waiting()).toBeNull();
  expect((await add(who, variantId)).waitingFrom).toBeNull();
  expect((await add(who, variantId, { day: day(30) })).waitingFrom).toBe(day(30));
  expect((await add(who, variantId, { day: day(10) })).waitingFrom).toBe(day(30));
  await asOwner(async (owner) => {
    await owner.query("SELECT portfolio.start_value_refresh($1, current_date)", [who.userId]);
    expect(await waiting()).toBe(day(30)); // it is at work, and has not done any day yet
    await owner.query("CALL portfolio.refresh_value($1, current_date)", [who.userId]);
  });
  expect(await waiting()).toBeNull();
});
