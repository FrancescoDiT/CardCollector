// The history with its filters, the rows of a file, and the list of what was just added (WU-45, steps 10 and 11).
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { z } from "zod";
import type * as contracts from "@/contracts/copies.ts";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import { movementsOf } from "@/server/copies/movements.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { self } from "@/server/subject.ts";
import { asOwner, version, type Version } from "./cards.ts";
import { make, put, takeAllOut, twoExpansions } from "./collections.help.ts";
import { add, ago, file, takeBack } from "./copies.help.ts";
import { anna, call, done, newPerson, own, refused } from "./help.ts";
import { euro, setPrice } from "./wishes.help.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

let magic: Awaited<ReturnType<typeof twoExpansions>>["magic"];
let pokemon: Awaited<ReturnType<typeof twoExpansions>>["pokemon"];
let who: Viewer;
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});
beforeEach(async () => void (who = await newPerson()));

type Filters = z.input<typeof contracts.history.input>;
type Item = z.output<typeof contracts.history.output>["items"][number];
const history = async (filters: Filters = {}) => done(await copies.history(who, filters)).data;
/** In few words: "20 +2 MM 1" are two copies of a card, twenty days ago, and "[5-9 3/4 +6]" is a file with its days, the rows that pass and all of them, its copies. */
const daysAgo = (day: string) => Math.round((Date.parse(ago(0)) - Date.parse(day)) / 86_400_000);
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const short = (item: Item) =>
  item.type === "import" ? `[${daysAgo(item.lastDay)}-${daysAgo(item.firstDay)} ${item.rows}/${item.allRows} ${signed(item.copies)}]` : `${daysAgo(item.day)} ${signed(item.change)} ${item.copy.printing.code}`;
const listed = async (filters?: Filters) => (await history(filters)).items.map(short);

// ---------- the history ----------

test("the newest day first, a file as one item under its last day, and the totals of the days", async () => {
  const [one, two, three] = [await magic(1), await magic(2), await pokemon(3)];
  await own(who, one.variantId, 5, { daysAgo: 20 });
  await own(who, one.variantId, -2, { daysAgo: 9, kind: "sale" });
  await file(who, [one.variantId, 1, 20], [two.variantId, 3, 9], [three.variantId, 2, 9]);
  await own(who, two.variantId, 4, { daysAgo: 9 });
  await own(who, three.variantId, 1);
  const { items, days, ...rest } = await history();
  expect(items.map(short)).toEqual(["0 +1 PP 3", "9 +4 MM 2", "[9-20 3/3 +6]", "9 -2 MM 1", "20 +5 MM 1"]);
  // The copy of the file of twenty days ago is under another day
  expect(days).toEqual([{ day: ago(0), copiesIn: 1, copiesOut: 0 }, { day: ago(9), copiesIn: 9, copiesOut: 2 }, { day: ago(20), copiesIn: 5, copiesOut: 0 }]);
  expect(rest).toEqual({ page: 1, pages: 1, total: 5, rows: 7, copiesIn: 16, copiesOut: 2, neverUsed: false, waitingFrom: ago(20) });
  expect(items[2]).toMatchObject({ type: "import", fileName: "cards.csv", importedAt: expect.stringMatching(/^20.*Z$/) as string });
});

test("a card dated one year ago is on that day, and the last registered of a day is the first one", async () => {
  const { variantId } = await magic(1);
  await add(who, variantId, { day: ago(3) });
  await add(who, variantId, { day: ago(365), quantity: 2 });
  await add(who, variantId, { day: ago(3), quantity: 3 });
  expect(await listed()).toEqual(["3 +3 MM 1", "3 +1 MM 1", "365 +2 MM 1"]);
});

test("every filter, alone and together", async () => {
  const [wizard, beast, magician] = [await magic(7), await pokemon(7), await version("LOB-005", "first")];
  await own(who, wizard.variantId, 2, { daysAgo: 100, kind: "purchase" });
  await own(who, magician.variantId, 1, { daysAgo: 50, kind: "gift" });
  await own(who, beast.variantId, 3, { daysAgo: 8 });
  await own(who, wizard.variantId, -1, { daysAgo: 2, kind: "trade" });
  await file(who, [wizard.variantId, 1, 60], [beast.variantId, 1, 4], [magician.variantId, 1, 3]);
  expect(await listed({ game: "magic" })).toEqual(["2 -1 MM 7", "[60-60 1/3 +1]", "100 +2 MM 7"]);
  expect(await listed({ search: "mago ner" })).toEqual(["[3-3 1/3 +1]", "50 +1 LDD-I005"]);
  expect(await listed({ search: "pp 7" })).toEqual(["[4-4 1/3 +1]", "8 +3 PP 7"]);
  expect(await listed({ kind: "purchase" })).toEqual(["[3-60 3/3 +3]", "100 +2 MM 7"]);
  expect(await listed({ days: 30 })).toEqual(["2 -1 MM 7", "[3-4 2/3 +2]", "8 +3 PP 7"]);
  expect(await listed({ game: "magic", search: "wizard", kind: "purchase", days: 90 })).toEqual(["[60-60 1/3 +1]"]);
  expect(await history({ game: "magic", kind: "gift" })).toMatchObject({ items: [], days: [], rows: 0, copiesIn: 0, copiesOut: 0, total: 0, pages: 1, neverUsed: false });
});

test("thirty days go from 29 days ago to today", async () => {
  const [inside, outside] = [await magic(3), await magic(4)];
  const { importId } = await file(who, [inside.variantId, 1, 29], [outside.variantId, 1, 30]);
  await own(who, inside.variantId, 2, { daysAgo: 29 });
  await own(who, outside.variantId, 2, { daysAgo: 30 });
  expect(await listed({ days: 30 })).toEqual(["29 +2 MM 3", "[29-29 1/2 +1]"]);
  expect(done(await copies.importRows(who, { importId, days: 30 })).data.items.map(({ day }) => day)).toEqual([ago(29)]);
});

test("nothing was ever registered, in a game or at all", async () => {
  expect(await history()).toMatchObject({ total: 0, neverUsed: true, waitingFrom: null });
  const { changeId } = await add(who, (await magic(1)).variantId);
  expect((await history({ game: "magic", search: "nobody has this" })).neverUsed).toBe(false);
  expect((await history({ game: "pokemon" })).neverUsed).toBe(true);
  done(await takeBack(who, changeId));
  expect((await history()).neverUsed).toBe(true);
});

test("sixty items on a page, with the totals of the whole day, and an empty page after the last one", async () => {
  const cards: Version[] = [];
  for (let n = 1; n <= 30; n++) cards.push(await magic(n));
  for (const [i, { variantId }] of [...cards, ...cards].entries()) await own(who, variantId, 1, { daysAgo: i < 30 ? 1 : 0, lang: i % 2 ? "it" : "en" });
  await own(who, cards[0]!.variantId, 1, { daysAgo: 1, condition: "EX" });
  await own(who, cards[0]!.variantId, 5, { daysAgo: 4 });
  const [first, second, third] = [await history(), await history({ page: 2 }), await history({ page: 3 })];
  expect([first.items.length, second.items.map(short)]).toEqual([60, ["1 +1 MM 1", "4 +5 MM 1"]]);
  expect(first.days).toEqual([{ day: ago(0), copiesIn: 30, copiesOut: 0 }, { day: ago(1), copiesIn: 31, copiesOut: 0 }]);
  expect(second.days).toEqual([first.days[1], { day: ago(4), copiesIn: 5, copiesOut: 0 }]);
  for (const { total, pages, rows, copiesIn } of [first, second, third]) expect([total, pages, rows, copiesIn]).toEqual([62, 2, 62, 66]);
  expect([third.items, third.days, third.page, third.neverUsed]).toEqual([[], [], 3, false]);
  const all = [...first.items, ...second.items].map((item) => (item.type === "movement" ? item.movementId : ""));
  expect(new Set(all).size).toBe(62);
});

test("a price is as it was typed, and is converted with the rate of its day", async () => {
  const { variantId } = await magic(9);
  await add(who, variantId, { kind: "purchase", quantity: 3, price: { amount: "10.00", currency: "USD" }, day: ago(100) });
  await add(who, variantId, { kind: "purchase", price: euro(4), day: ago(2) });
  await add(who, variantId, { kind: "purchase", day: ago(1), note: "No receipt" });
  const { rows: [on] } = await sql<{ one: string; all: string; today: string }>`
    SELECT round(10 / t.rate, 2)::text AS one, round(30 / t.rate, 2)::text AS all, round(10 / n.rate, 2)::text AS today
      FROM market.exchange_rate t, market.exchange_rate n WHERE t.rate_on = ${ago(100)} AND n.rate_on = ${ago(0)}`.execute(db);
  expect(on!.one).not.toBe(on!.today);
  const prices = (await history()).items.map((item) => item.type === "movement" && [item.price, item.note]);
  expect(prices).toEqual([
    [null, "No receipt"], [{ typed: euro(4), amount: "4.00", total: "4.00" }, null], [{ typed: { amount: "10.00", currency: "USD" }, amount: on!.one, total: on!.all }, null]]);
});

test("a movement has its card in the language of the copy, and a version only when there is another one", async () => {
  const [magician, zard] = [await version("LOB-005", "first"), await version("MEW 006")];
  await asOwner((owner) => owner.query("UPDATE catalog.printing_i18n SET image_small_url = 'https://example.org/' || lang_code WHERE printing_id = $1", [magician.printingId]));
  const ids: string[] = [];
  for (const { variantId } of [magician, zard]) ids.push((await add(who, variantId, { condition: "EX" })).movementId);
  const hers = (await add(anna, zard.variantId, { condition: "PO" })).movementId;
  const rows = await movementsOf(self(who), who, [ids[1]!, hers, ids[0]!]); // in the order asked, and without the one of somebody else
  expect(rows.map(({ copy: { printing, version, lang, condition } }) => [printing.code, printing.picture, version, lang, condition])).toEqual([
    ["MEW 006/165", null, null, "it", "EX"], ["LDD-I005", { lang: "it" }, expect.objectContaining({ variantId: magician.variantId, edition: "first" }), "it", "EX"]]);
});

test("the rows of a file, a page at a time and with the filters of the history around it", async () => {
  const cards: Version[] = [];
  for (let n = 1; n <= 30; n++) cards.push(await magic(n), await magic(n, "foil"));
  cards.push(await pokemon(1), await pokemon(2));
  const { importId } = await file(who, ...cards.map(({ variantId }, i): [string, number, number] => [variantId, 1, i]));
  await own(who, cards[0]!.variantId, 9);
  const rows = async (filters: Filters = {}) => done(await copies.importRows(who, { importId, ...filters })).data;
  const [first, second, third] = [await rows(), await rows({ page: 2 }), await rows({ page: 3 })];
  expect([first.items.length, first.total, first.pages]).toEqual([60, 62, 2]);
  expect([...first.items, ...second.items].map(({ day }) => daysAgo(day))).toEqual(cards.map((_, i) => i));
  expect(third).toEqual({ items: [], page: 3, pages: 2, total: 62 });
  expect((await rows({ game: "pokemon" })).items.map(({ copy }) => copy.printing.code)).toEqual(["PP 1", "PP 2"]);
  expect((await rows({ search: "mm 7", days: 30 })).total).toBe(2);
  expect(await rows({ kind: "gift" })).toEqual({ items: [], page: 1, pages: 1, total: 0 });
  expect(await copies.importRows(anna, { importId })).toEqual(refused("notFound"));
});

// ---------- what was just added ----------

test("what was added since the first one, without what was undone, cancelled, or is too old to be undone", async () => {
  const [one, two, three] = [await magic(1), await magic(2), await pokemon(1)];
  await add(who, three.variantId); // before the app was opened
  const collectionId = await make(who, "All");
  const first = await add(who, one.variantId, { quantity: 2, day: ago(7) });
  const undone = await add(who, two.variantId);
  const cancelled = await add(who, two.variantId, { quantity: 4 });
  const kept = await add(who, three.variantId, { quantity: 3, collectionId });
  await setPrice(three.variantId, null);
  const list = async () => done(await copies.justAdded(who, { since: first.changeId })).data;
  expect((await list()).items).toHaveLength(4);
  done(await takeBack(who, undone.changeId));
  done(await copies.cancelMovement(who, call({ movementId: cancelled.movementId })));
  const { items, ...totals } = await list();
  expect(items).toMatchObject([
    { changeId: kept.changeId, copies: 3, day: ago(0), price: null, collection: { collectionId, name: "All", hue: 10 }, copy: { holdingId: kept.holdingId, variantId: three.variantId, version: null } },
    { changeId: first.changeId, copies: 2, day: ago(7), price: "1.00", collection: null, copy: { holdingId: first.holdingId, version: { finish: "normal" } } },
  ]);
  expect(totals).toEqual({ copies: 5, value: { value: "2.00", priced: 2, unpriced: 3 }, waitingFrom: ago(7) });

  await takeAllOut(who, collectionId, kept.holdingId);
  expect((await list()).items[0]!.collection).toBeNull();
  await put(who, collectionId, kept.holdingId);
  done(await collections.update(who, call({ collectionId, name: "Another name" })));
  expect((await list()).items[0]!.collection).toMatchObject({ name: "Another name" });

  // The first one can no longer be undone, then the clean up takes its row away
  await sql`UPDATE portfolio.change SET made_at = made_at - interval '2 days' WHERE user_id = ${who.userId} AND change_id <> ${kept.changeId}`.execute(db);
  expect((await list()).items.map(({ changeId }) => changeId)).toEqual([kept.changeId]);
  await sql`DELETE FROM portfolio.change WHERE change_id = ${first.changeId}`.execute(db);
  expect(await copies.justAdded(who, { since: first.changeId })).toEqual(refused("notFound"));
  expect(done(await copies.justAdded(who, { since: kept.changeId })).data).toMatchObject({ copies: 3, items: [{ changeId: kept.changeId }] });
  expect(await copies.justAdded(anna, { since: kept.changeId })).toEqual(refused("notFound"));
});
