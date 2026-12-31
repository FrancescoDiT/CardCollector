// The readings of the analytics (WU-51, steps 4 to 9), with small binders whose numbers are known. Random binders are at the end, and the times in overview.large.test.ts.
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import * as cardPage from "@/server/card-page/card-page.ts";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import * as overview from "@/server/overview/overview.ts";
import type { Viewer } from "@/server/session.ts";
import { ask, loaded, prices, saveEvenings } from "./analytics.help.ts";
import { randomBinder } from "./analytics.random.ts";
import { addCards, asOwner, version, type Version } from "./cards.ts";
import { twoExpansions } from "./collections.help.ts";
import { add, ago } from "./copies.help.ts";
import { done, newPerson, own } from "./help.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

let magic: Awaited<ReturnType<typeof twoExpansions>>["magic"];
let pokemon: Awaited<ReturnType<typeof twoExpansions>>["pokemon"];
/** A card of Magic, one of Pokémon that is always worth 10 €, and one of Yu-Gi-Oh! without any price. */
let card: Version;
let anchor: Version;
let unpriced: Version;
let who: Viewer;
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
  [card, anchor, unpriced] = [await magic(1), await pokemon(1), await version("LOB-005", "first")];
  await asOwner((owner) => owner.query("DELETE FROM market.price_history"));
  await prices(anchor, { 380: 10, 330: 10, 280: 10, 230: 10, 180: 10, 130: 10, 80: 10, 30: 10, 0: 10 });
  await prices(unpriced, {});
});
beforeEach(async () => {
  who = await newPerson();
  await asOwner((owner) => owner.query("DELETE FROM ingest.sync_run"));
});
/** So the history of who asks starts before the period. */
const longAgo = () => own(who, anchor.variantId, 1, { daysAgo: 90 });
const dollars = () => ({ ...who, currency: "USD" as const });
const rate = async (daysAgo: number) => Number((await sql<{ rate: string }>`SELECT rate FROM market.exchange_rate WHERE quote = 'USD' AND rate_on = current_date - ${daysAgo}::int`.execute(db)).rows[0]!.rate);

// ---------- the headline ----------

/** The change of the last thirty days in few words: the two ends, and the two parts. */
async function change(viewer = who) {
  await saveEvenings(who);
  const { start, value, change } = await ask(viewer).headline();
  return [start!.value.value, value.value, change!.fromPrices, change!.fromCards];
}

test("copies that come in and leave count at the price of their day, and the rest is of the prices", async () => {
  await longAgo();
  await prices(card, { 40: 4, 20: 5, 10: 6, 0: 8 });
  await own(who, card.variantId, 2, { daysAgo: 35 });
  await own(who, card.variantId, 3, { daysAgo: 20 });
  await own(who, card.variantId, -1, { daysAgo: 10, kind: "sale" });
  await saveEvenings(who);
  expect(await ask(who).headline()).toEqual({
    period: { first: ago(90), from: ago(29), to: ago(0), base: ago(30), today: ago(0), clipped: false },
    copies: 5, cards: 2, value: { value: "42.00", priced: 5, unpriced: 0 }, start: { copies: 3, value: { value: "18.00", priced: 3, unpriced: 0 } },
    // In: 3 × 5. Out: 6. The four that stay went from 4, 4, 5, 5 … to 8, and the one that left from 4 to 6
    change: { amount: "24.00", growth: 24 / 18, fromPrices: "15.00", fromCards: "9.00" }, added: 3, removed: 1,
    now: { copies: 5, value: { value: "42.00", priced: 5, unpriced: 0 } }, copiesOfOtherGames: 0, hasPrices: true, pricesDay: ago(0), waitingFrom: null,
  });
});

test("without a price on the day of the movement: the first one after it, or the one of the end, or zero", async () => {
  await longAgo();
  await own(who, card.variantId, 1, { daysAgo: 20 });
  await prices(card, { 10: 5, 0: 7 });
  expect(await change()).toEqual(["10.00", "17.00", "2.00", "5.00"]);
  await prices(card, { 0: 7 });
  expect(await change()).toEqual(["10.00", "17.00", "0.00", "7.00"]);
  await prices(card, {});
  expect(await change()).toEqual(["10.00", "10.00", "0.00", "0.00"]);
  expect((await ask(who).headline()).value).toEqual({ value: "10.00", priced: 1, unpriced: 1 });
});

test("a copy that was there without a price comes in with its first one", async () => {
  await longAgo();
  await own(who, card.variantId, 2, { daysAgo: 60 });
  await prices(card, { 10: 5, 0: 7 });
  expect(await change()).toEqual(["10.00", "24.00", "4.00", "10.00"]);
  expect((await ask(who).headline()).start).toEqual({ copies: 3, value: { value: "10.00", priced: 1, unpriced: 2 } });
});

test("a copy whose price is too old at the end leaves with the last one it had", async () => {
  await longAgo();
  await own(who, card.variantId, 2, { daysAgo: 60 });
  await prices(card, { 75: 5 });
  expect(await change()).toEqual(["20.00", "10.00", "0.00", "-10.00"]);
  await prices(card, { 75: 5, 61: 6 });
  expect(await change()).toEqual(["22.00", "10.00", "0.00", "-12.00"]);
  // One sold while its price was still good, one bought after
  await own(who, card.variantId, -1, { daysAgo: 20, kind: "sale" });
  await own(who, card.variantId, 1, { daysAgo: 1 });
  expect(await change()).toEqual(["22.00", "10.00", "0.00", "-12.00"]);
});

test("in another currency each day has its own rate", async () => {
  await longAgo();
  await own(who, card.variantId, 1, { daysAgo: 20 });
  await prices(card, { 20: 5, 0: 5 });
  const [start, then, now] = [await rate(30), await rate(20), await rate(0)];
  const [was, is, came] = [(10 * start).toFixed(2), (15 * now).toFixed(2), (5 * then).toFixed(2)];
  expect(await change(dollars())).toEqual([was, is, (Number(is) - Number(was) - Number(came)).toFixed(2), came]);

  // Prices in dollars: the first after a day without one has the rate of its day, and the last one the rate of the evening on which it is still good
  await prices(card, { 10: 5, 0: 5 }, { currency: "USD" });
  expect((await change())[3]).toBe((5 / (await rate(10))).toFixed(2));
  await own(who, card.variantId, 1, { daysAgo: 60 });
  await prices(card, { 61: 5 }, { currency: "USD" });
  const [before, after, , left] = await change();
  expect([before, after]).toEqual([(10 + 5 / start).toFixed(2), "10.00"]);
  expect(left).toBe((5 / then - 10 / (await rate(2))).toFixed(2));
});

test("a card registered today has the price of today, also when the saved ones stop before: nothing comes from the prices", async () => {
  await longAgo();
  await prices(card, { 20: 5, 0: 9 });
  await own(who, card.variantId, 1);
  expect(await change()).toEqual(["10.00", "19.00", "0.00", "9.00"]);
});

test("the first day of a binder has nothing to compare, and the second one starts from it", async () => {
  await prices(card, { 1: 4, 0: 5 });
  await own(who, card.variantId, 1);
  const today = await ask(who).headline();
  expect(today).toMatchObject({ period: { first: ago(0), base: ago(0), clipped: true }, start: null, change: null, copies: 1, added: 0, value: { value: "5.00" } });
  expect((await ask(who).value()).points).toEqual([{ day: ago(0), total: "5.00", yugioh: null, pokemon: null, magic: "5.00", oldPrices: false }].map((point) => ({ ...point, yugioh: "0.00", pokemon: "0.00" })));
  expect((await ask(who).added()).columns).toEqual([]);

  who = await newPerson();
  await own(who, card.variantId, 1, { daysAgo: 1 });
  await own(who, card.variantId, 2);
  await saveEvenings(who);
  expect(await ask(who).headline()).toMatchObject({
    period: { first: ago(1), from: ago(1), base: ago(1), clipped: true }, start: { copies: 1, value: { value: "4.00" } }, added: 2, change: { amount: "11.00", fromCards: "10.00", fromPrices: "1.00", growth: 2.75 },
  });
});

test("a period that ended before today, with the binder of now beside it", async () => {
  await longAgo();
  await prices(card, { 50: 3, 25: 4, 0: 9 });
  await own(who, card.variantId, 2, { daysAgo: 50 });
  await own(who, card.variantId, 1, { daysAgo: 5 });
  await saveEvenings(who);
  const period = { from: ago(39), to: ago(20) };
  const headline = await ask(who).headline({ period });
  expect(headline).toMatchObject({ copies: 3, value: { value: "18.00" }, start: { copies: 3, value: { value: "16.00" } }, change: { fromPrices: "2.00", fromCards: "0.00" }, added: 0, now: { copies: 4, value: { value: "37.00" } } });
  const { points } = await ask(who).value({ period });
  expect([points.length, points[0]!.total, points.at(-1)!.total]).toEqual([21, "16.00", "18.00"]);
  // One game only: the copies of the others are said apart
  expect(await ask(who).headline({ game: "magic", period })).toMatchObject({ copies: 2, value: { value: "8.00" }, now: { copies: 3, value: { value: "27.00" } }, copiesOfOtherGames: 1 });
  expect(await ask(who).spent({ period })).toMatchObject({ all: { notRecorded: 3 } });
  expect((await ask(who).top({ period })).items.map(({ value }) => value)).toEqual(["10.00", "8.00"]);
});

test("a binder without any price has no zero that looks like a value", async () => {
  await own(who, unpriced.variantId, 2, { daysAgo: 40 });
  await saveEvenings(who);
  const [headline, value, mix, top] = [await ask(who).headline(), await ask(who).value(), await ask(who).mix(), await ask(who).top()];
  expect(headline).toMatchObject({ copies: 2, value: { value: "0.00", priced: 0, unpriced: 2 }, start: { copies: 2, value: { priced: 0, unpriced: 2 } }, change: { growth: null }, hasPrices: false });
  expect(value).toMatchObject({ games: [], gamesWithoutPrices: ["yugioh"] });
  expect(new Set(value.points.map(({ total, yugioh, magic }) => `${total} ${yugioh} ${magic}`))).toEqual(new Set(["null null 0.00"]));
  expect(mix).toMatchObject({ unpriced: 2, set: { byCopies: { groups: [{ copies: 2, share: 1 }], rest: null }, byValue: { groups: [], rest: null } } });
  expect(top).toEqual({ items: [], share: 0, cards: 0 });
  expect(await ask(who).headline({ game: "magic" })).toMatchObject({ copies: 0, copiesOfOtherGames: 2, hasPrices: false, value: { value: "0.00", priced: 0, unpriced: 0 } });

  // Without a rate of exchange every copy is without a price in that currency, but the prices are there
  await own(who, card.variantId, 1);
  await prices(card, { 0: 5 });
  const pounds = ask({ ...who, currency: "GBP" as "USD" });
  expect(await pounds.headline()).toMatchObject({ value: { value: "0.00", priced: 0, unpriced: 3 }, hasPrices: true });
  expect((await pounds.value()).points.at(-1)!.total).toBeNull();
  expect(await pounds.top()).toEqual({ items: [], share: 0, cards: 0 });
  expect(await pounds.movers()).toMatchObject({ minimum: null });
});

// ---------- the value by day ----------

const totals = async (viewer = who) => (await ask(viewer).value()).points.map(({ total }) => total);

test("a card sold and one registered with an old date: until the program passes, the evenings that wait say what is known", async () => {
  await prices(card, { 60: 500, 30: 500, 0: 500 });
  await longAgo();
  await own(who, card.variantId, 1, { daysAgo: 60 });
  await own(who, card.variantId, -1, { daysAgo: 20, kind: "sale" });
  await saveEvenings(who);
  await asOwner((owner) => owner.query("DELETE FROM portfolio.value_daily WHERE user_id = $1 AND day >= current_date - 25", [who.userId]));
  await own(who, anchor.variantId, 1, { daysAgo: 25 });
  const { waitingFrom } = await ask(who).headline();
  expect(waitingFrom).toBe(ago(25));
  // 30 to 21 days ago with the card of 500, then without
  expect(await totals()).toEqual([...Array.from({ length: 10 }, () => "510.00"), ...Array.from({ length: 20 }, () => "10.00"), "20.00"]);
  const { points } = done(await overview.value(who, { days: 30 })).data;
  expect(points.slice(10, 30).map(({ value }) => value)).toEqual(Array.from({ length: 20 }, () => "10.00"));
  await saveEvenings(who);
  expect(await totals()).toEqual([...Array.from({ length: 5 }, () => "510.00"), ...Array.from({ length: 5 }, () => "520.00"), ...Array.from({ length: 21 }, () => "20.00")]);
});

test("the same without the copy that was there since long: the evenings that wait have no total", async () => {
  await prices(card, { 60: 500, 30: 500, 0: 500 });
  await own(who, card.variantId, 1, { daysAgo: 60 });
  await own(who, card.variantId, -1, { daysAgo: 20, kind: "sale" });
  await saveEvenings(who);
  await asOwner((owner) => owner.query("DELETE FROM portfolio.value_daily WHERE user_id = $1 AND day >= current_date - 25", [who.userId]));
  await own(who, anchor.variantId, 1, { daysAgo: 25 });
  const points = await totals();
  expect(points.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => "500.00"));
  expect(points.slice(10)).toEqual([...Array.from({ length: 20 }, () => null), "10.00"]);
});

test("in dollars the last point is the headline, the overview and the card list", async () => {
  await longAgo();
  await prices(card, { 30: 7.33, 0: 9.99 });
  await own(who, card.variantId, 3, { daysAgo: 29 });
  await saveEvenings(who);
  const viewer = dollars();
  const [headline, { points }] = [await ask(viewer).headline(), await ask(viewer).value()];
  expect(points.at(-1)!.total).toBe((39.97 * (await rate(0))).toFixed(2));
  expect([points.at(-1)!.total, points[0]!.total]).toEqual([headline.value.value, headline.start!.value.value]);
  const { value } = done(await overview.value(viewer, { days: 30 })).data;
  expect(value).toEqual(headline.value);
});

test("a day without the file of a game is marked only for who had that game, and never today", async () => {
  for (const daysAgo of [20, 19, 18, 16, 15]) await loaded("magic", daysAgo);
  await loaded("magic", 17, "failed");
  for (const daysAgo of [20, 18, 17, 16]) await loaded("pokemon", daysAgo);
  await longAgo();
  await own(who, card.variantId, 1, { daysAgo: 18 });
  await saveEvenings(who);
  const old = async (game: "magic" | "pokemon" | null) => (await ask(who).value({ game, period: { from: ago(24), to: ago(14) } })).points.filter(({ oldPrices }) => oldPrices).map(({ day }) => day);
  expect(await old("pokemon")).toEqual([ago(19), ago(15), ago(14)]);
  expect(await old("magic")).toEqual([ago(17), ago(14)]);
  expect(await old(null)).toEqual([ago(19), ago(17), ago(15), ago(14)]);
  expect((await ask(who).value()).points.at(-1)).toMatchObject({ day: ago(0), oldPrices: false });
});

test("a history of fifteen years has a point for each week, and the prices of three days ago are still good", async () => {
  await prices(card, { 60: 4, 3: 5 });
  await own(who, card.variantId, 1, { daysAgo: 15 * 365 });
  await asOwner(async (owner) => {
    await owner.query(`INSERT INTO portfolio.value_daily (user_id, game_id, day, cards, priced_cards, total_value)
      SELECT $1, game_id, current_date - n, 1, 1, 4 FROM catalog.game, generate_series(1, 15 * 365) n WHERE code = 'magic'`, [who.userId]);
    await owner.query("UPDATE portfolio.app_user SET value_due_from = current_date WHERE user_id = $1", [who.userId]);
  });
  const { points } = await ask(who).value({ period: { from: "2000-01-01", to: ago(0) } });
  expect(points.length).toBeGreaterThan(780);
  expect(points.length).toBeLessThan(787);
  expect([points[0], points.at(-1)]).toEqual([expect.objectContaining({ day: ago(15 * 365), total: "4.00" }), expect.objectContaining({ day: ago(0), total: "5.00" })]);
  expect((await ask(who).added({ period: { days: 365 } })).unit).toBe("month");
  expect(await ask({ ...who, pricesDay: ago(3) }).headline()).toMatchObject({ value: { value: "5.00", priced: 1 }, pricesDay: ago(3) });
});

// ---------- what came in ----------

test("the columns, the kinds and the headline count the same movements", async () => {
  await own(who, anchor.variantId, 5, { daysAgo: 25 }); // the first day of the history is the start, and is not counted
  await own(who, card.variantId, 4, { daysAgo: 12, kind: "purchase" });
  await own(who, card.variantId, -3, { daysAgo: 11, kind: "loss" });
  await own(who, unpriced.variantId, 2, { daysAgo: 11, kind: "correction" });
  await own(who, unpriced.variantId, -1, { daysAgo: 3, kind: "correction" });
  await add(who, card.variantId, { day: ago(2), kind: "purchase", quantity: 2, price: { amount: "3.50", currency: "USD" } });
  await saveEvenings(who);
  const [headline, added, kinds] = [await ask(who).headline(), await ask(who).added(), await ask(who).kinds()];
  expect(headline).toMatchObject({ added: 8, removed: 4, period: { base: ago(25) } });
  expect(added).toMatchObject({ unit: "day", games: ["yugioh", "pokemon", "magic"] });
  expect(added.columns).toHaveLength(25);
  expect(added.columns.filter(({ total }) => total > 0)).toEqual([
    { from: ago(12), to: ago(12), total: 4, yugioh: 0, pokemon: 0, magic: 4 }, { from: ago(11), to: ago(11), total: 2, yugioh: 2, pokemon: 0, magic: 0 }, { from: ago(2), to: ago(2), total: 2, yugioh: 0, pokemon: 0, magic: 2 },
  ]);
  expect(kinds).toEqual({ kinds: [{ kind: "purchase", added: 6, removed: 0 }, { kind: "loss", added: 0, removed: 3 }, { kind: "correction", added: 2, removed: 1 }], paid: (7 / (await rate(2))).toFixed(2), withoutAmount: 4 });
  expect(await ask(who).added({ game: "pokemon" })).toMatchObject({ games: ["pokemon"] });
});

test("the last thirty days of the history are the thirty days of the analytics", async () => {
  await longAgo();
  for (const daysAgo of [31, 30, 29, 0]) await own(who, card.variantId, 1, { daysAgo });
  await saveEvenings(who);
  const history = done(await copies.history(who, { days: 30 })).data;
  expect([(await ask(who).headline()).added, history.copiesIn]).toEqual([2, 2]);
});

// ---------- the prices that moved ----------

test("the rises and the falls: from one euro on, and only what was already there", async () => {
  await longAgo();
  const [up, down, small, bought, twice] = [await magic(2), await magic(3), await magic(4), await magic(5), await magic(6)];
  await prices(up, { 30: 2, 15: 3, 0: 5 });
  await prices(down, { 30: 40, 0: 30 });
  await prices(small, { 30: 0.02, 0: 0.1 });
  await prices(bought, { 30: 2, 0: 50 });
  await prices(twice, { 30: 100, 0: 110 });
  for (const { variantId } of [up, down, small]) await own(who, variantId, 1, { daysAgo: 40 });
  await own(who, bought.variantId, 1, { daysAgo: 1 });
  await own(await newPerson(), bought.variantId, 1, { daysAgo: 365 });
  // Already there in another language: one row, with the kind that has most copies
  await own(who, twice.variantId, 1, { daysAgo: 40, lang: "en" });
  await own(who, twice.variantId, 2, { daysAgo: 5, lang: "ja" });
  await saveEvenings(who);

  const { byAmount, byRatio, minimum } = await ask(who).movers();
  const short = (rows: typeof byAmount.up) => rows.map(({ version, lang, change, ratio }) => [version.variantId, lang, change, Number(ratio.toFixed(4))]);
  expect(short(byAmount.up)).toEqual([[twice.variantId, "ja", "10.00", 0.1], [up.variantId, "it", "3.00", 1.5]]);
  expect(short(byRatio.up)).toEqual([[up.variantId, "it", "3.00", 1.5], [twice.variantId, "ja", "10.00", 0.1]]);
  expect(short(byAmount.down)).toEqual([[down.variantId, "it", "-10.00", -0.25]]);
  expect(byRatio.down).toEqual(byAmount.down);
  expect(minimum).toBe("1.00");
  const { before, after, line } = byRatio.up[0]!;
  expect([before, after, line.length, line[0], line.at(-1)]).toEqual(["2.00", "5.00", 31, "2.00", "5.00"]);
  expect(new Set(line)).toEqual(new Set(["2.00", "3.00", "5.00"]));
  // Since yesterday the bought one was there too, and between two evenings one after the other the line has only the ends
  expect((await ask(who).movers({ period: { from: ago(0), to: ago(0) } })).byAmount.up.map((row) => row.line)).toEqual([["2.00", "50.00"], ["100.00", "110.00"], ["3.00", "5.00"]]);
});

test("five for each list, in the currency of who looks: a price that moved little can go up in euro and down in dollars", async () => {
  await longAgo();
  for (let n = 7; n <= 13; n++) {
    const { variantId } = await magic(n);
    await prices({ variantId }, { 30: 100, 0: 100 + n });
    await own(who, variantId, 1, { daysAgo: 40 });
  }
  await prices(card, { 30: 1000, 0: 1000.01 });
  await own(who, card.variantId, 1, { daysAgo: 40 });
  await saveEvenings(who);
  const inEuro = await ask(who).movers();
  expect(inEuro.byAmount.up.map(({ change }) => change)).toEqual(["13.00", "12.00", "11.00", "10.00", "9.00"]);
  expect(inEuro.byAmount.down).toEqual([]);
  const [then, now] = [await rate(30), await rate(0)];
  const rising = await ask(dollars()).movers();
  const change = (1000.01 * now - 1000 * then).toFixed(2);
  const all = [...rising.byAmount.up, ...rising.byAmount.down].map((row) => row.change);
  if (now < then) expect(rising.byAmount.down[0]!.change).toBe(change);
  else expect(all).toContain(change);
  expect(rising.minimum).toBe(now.toFixed(2));
});

// ---------- what was paid ----------

test("paid against worth, as in the three lines of the unit, by game and by expansion", async () => {
  const at = { quantity: 1, kind: "purchase" as const, price: { amount: "10.00", currency: "EUR" as const } };
  const [one, two, three] = [await magic(14), await magic(15), await pokemon(2)];
  for (const each of [one, two, three]) await prices(each, { 50: 15, 0: 15 });
  await add(who, one.variantId, { ...at, quantity: 2, day: ago(9) });
  await own(who, one.variantId, -1, { daysAgo: 8, kind: "sale" });
  await add(who, two.variantId, { ...at, day: ago(9) });
  await own(who, two.variantId, 1, { daysAgo: 9 });
  await own(who, two.variantId, -1, { daysAgo: 8, kind: "sale" });
  await add(who, three.variantId, { ...at, day: ago(9) });
  await own(who, three.variantId, -1, { daysAgo: 8, kind: "sale" });
  await add(who, three.variantId, { ...at, price: { amount: "20.00", currency: "EUR" }, day: ago(7) });
  await add(who, unpriced.variantId, { ...at, day: ago(7) });
  await own(who, unpriced.variantId, 3, { daysAgo: 7 });
  const { all, games, sets, otherSets } = await ask(who).spent();
  const nothing = { copies: 0, paid: "0.00", worth: "0.00", difference: "0.00", growth: null, notRecorded: 0, noPrice: 0, noPricePaid: "0.00" };
  expect(all).toEqual({ copies: 3, paid: "40.00", worth: "45.00", difference: "5.00", growth: 0.125, notRecorded: 3, noPrice: 1, noPricePaid: "10.00" });
  expect(games).toEqual([
    { ...nothing, notRecorded: 3, noPrice: 1, noPricePaid: "10.00", game: "yugioh" }, { ...nothing, copies: 1, paid: "20.00", worth: "15.00", difference: "-5.00", growth: -0.25, game: "pokemon" },
    { ...nothing, copies: 2, paid: "20.00", worth: "30.00", difference: "10.00", growth: 0.5, game: "magic" },
  ]);
  expect(sets.map(({ set, difference }) => [set.code, difference])).toEqual([["MM", "10.00"], ["PP", "-5.00"], ["LOB", "0.00"]]);
  expect(otherSets).toBeNull();

  // The page of the card says the same average
  const { holdings } = done(await cardPage.copies(who, { printingId: three.printingId })).data;
  expect(holdings.map(({ averagePaid }) => averagePaid)).toEqual(["20.00"]);

  // Up to a day before the last purchase, and a card worth fifteen times what it was paid
  await saveEvenings(who);
  expect((await ask(who).spent({ game: "pokemon", period: { from: ago(20), to: ago(8) } })).all).toEqual(nothing);
  await prices(three, { 0: 300 });
  expect((await ask(who).spent({ game: "pokemon" })).all).toMatchObject({ growth: 14, difference: "280.00" });
});

test("more than two hundred expansions: the others together", async () => {
  await addCards(...Array.from({ length: 203 }, (_, i) => ({
    game: "magic" as const, code: `Z${i}`, name: `Many ${i}`, slug: `many-${i}`, released: "2019-01-01", cards: [{ number: "1", name: `Card ${i}`, rarity: "Common", versions: { normal: 1 } }],
  })));
  await sql`
    WITH mine AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
      SELECT ${who.userId}, v.variant_id, 'en', 'NM' FROM catalog.printing_variant v JOIN catalog.printing USING (printing_id) JOIN catalog.card_set s USING (set_id) WHERE s.slug LIKE 'many-%' AND s.slug <> 'many-cards' RETURNING holding_id)
    INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, 1, 'pack' FROM mine`.execute(db);
  const [spent, mix] = [await ask(who).spent(), await ask(who).mix()];
  expect(spent.sets).toHaveLength(200);
  expect(spent.otherSets).toMatchObject({ sets: 3, notRecorded: 3 });
  expect(mix.set.byCopies.groups).toHaveLength(8);
  expect(mix.set.byCopies.rest).toEqual({ groups: 195, copies: 195, share: 195 / 203 });
  expect(mix.set.byValue.rest).toEqual({ groups: 195, value: "195.00", share: 195 / 203 });
});

// ---------- how the binder is divided ----------

test("the five ways add up to the binder, and nine groups are shown without a rest", async () => {
  await addCards(
    { game: "magic", code: "RAR", name: "Rarities", slug: "rarities", released: "2020-01-01", cards: Array.from({ length: 9 }, (_, i) => ({ number: `${i + 1}`, name: `Kind ${i}`, rarity: i === 0 ? "unknown" : `Rarity ${i}`, versions: { normal: 1 + i } })) });
  for (let n = 1; n <= 9; n++) await own(who, (await version(`RAR ${n}`)).variantId, n, { condition: n % 2 ? "PO" : "MT", lang: n > 5 ? "en" : "it" });
  const nine = await ask(who).mix({ game: "magic" });
  expect(nine.game).toBeNull();
  expect(nine.rarity.byCopies.groups.map(({ what, copies }) => [what.name, copies])).toEqual([...Array.from({ length: 8 }, (_, i) => [`Rarity ${8 - i}`, 9 - i]), [null, 1]]);
  expect(nine.rarity.byCopies.rest).toBeNull();
  expect(nine.condition.byCopies.groups.map(({ what, copies }) => [what, copies])).toEqual([["MT", 20], ["PO", 25]]);

  // A tenth group: eight and two together. The cards without a rarity of two games are two groups
  await own(who, (await version("SR03-ENTKN")).variantId, 4);
  const { game, rarity, set, lang, condition, unpriced: without } = await ask(who).mix();
  expect(without).toBe(4);
  expect(rarity.byCopies.groups.map(({ what }) => what)).toContainEqual({ game: "yugioh", name: null });
  expect(rarity.byCopies.rest).toMatchObject({ groups: 2, copies: 3 });
  expect(rarity.byValue).toMatchObject({ rest: null });
  expect(rarity.byValue.groups.map(({ what }) => what)).toContainEqual({ game: "magic", name: null });
  expect(rarity.byValue.groups.map(({ what }) => what)).not.toContainEqual({ game: "yugioh", name: null });
  for (const { byCopies, byValue } of [game!, rarity, set, lang, condition]) {
    expect(byCopies.groups.reduce((sum, { copies }) => sum + copies, byCopies.rest?.copies ?? 0)).toBe(49);
    expect(byValue.groups.reduce((sum, { value }) => sum + Number(value), Number(byValue.rest?.value ?? 0))).toBeCloseTo(285, 6);
    for (const { groups, rest } of [byCopies, byValue]) expect(groups.reduce((sum, { share }) => sum + share, rest?.share ?? 0)).toBeCloseTo(1, 9);
  }
});

test("the cards that hold most of the value, with all their versions and languages", async () => {
  for (let n = 16; n <= 27; n++) await own(who, (await magic(n)).variantId, 1);
  await own(who, (await magic(16, "foil")).variantId, 2, { lang: "ja" });
  await own(who, unpriced.variantId, 7);
  const whole = Array.from({ length: 12 }, (_, i) => 16 + i).reduce((sum, n) => sum + n, 0) + 2 * 116;
  const { items, share, cards } = await ask(who).top();
  expect(items.map(({ printing, copies, value, lang }) => [printing.number, copies, value, lang])).toEqual([
    ["16", 3, "248.00", "ja"], ...Array.from({ length: 9 }, (_, i) => [String(27 - i), 1, `${27 - i}.00`, "it"])]);
  expect(cards).toBe(12);
  expect(items[0]!.share).toBeCloseTo(248 / whole, 9);
  expect(share).toBeCloseTo((whole - 17 - 18) / whole, 9);
  // The most precious copies are first, and a card without a price comes after
  const { items: first } = done(await overview.topCards(who, {})).data;
  expect(first[0]).toMatchObject({ lang: "ja", price: "116.00" });
});

// ---------- random binders ----------

test("random binders against a calculation copy by copy, with sources, currencies, holes in the prices and periods of every kind", async () => {
  for (let seed = 1; seed <= 25; seed++) expect(await randomBinder(seed), `seed ${seed}`).toEqual([]);
}, 120_000);
