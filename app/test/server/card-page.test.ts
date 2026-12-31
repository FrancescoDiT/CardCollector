// The page of a card: what it is, what it costs, its copies, what happened to them and the same card elsewhere (WU-46, steps 1 to 4).
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import * as cardPage from "@/server/card-page/card-page.ts";
import { factsOf } from "@/server/card-page/facts.ts";
import * as cards from "@/server/cards/cards.ts";
import * as catalogue from "@/server/catalogue/catalogue.ts";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import * as places from "@/server/places/places.ts";
import type { Viewer } from "@/server/session.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import type { Card } from "../database/catalogue.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { make, put } from "./collections.help.ts";
import { add, ago, takeBack } from "./copies.help.ts";
import { anna, call, done, mario, newPerson, own, refused } from "./help.ts";
import { check, euro, setPrice, wish } from "./wishes.help.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

let who: Viewer;
beforeAll(() => void vi.spyOn(console, "log").mockImplementation(() => {}));
beforeEach(async () => void (who = await newPerson()));

const head = async (printingId: string) => done(await cardPage.head(who, { printingId })).data;
const copiesOf = async (printingId: string) => done(await cardPage.copies(who, { printingId })).data;
const movementsOf = async (printingId: string, page = 1) => done(await cardPage.movements(who, { printingId, page })).data;
const othersOf = async (printingId: string, page = 1) => done(await cardPage.otherPrintings(who, { printingId, page })).data;
const pricesOf = async (printingId: string, days: 7 | 30 | 90 | 365 = 30, by = who) => done(await cardPage.prices(by, { printingId, days })).data.versions;
const lineOf = async (variantId: string, printingId: string, days?: 7 | 30 | 90 | 365, by = who) => (await pricesOf(printingId, days, by)).find((one) => one.variantId === variantId)!.history;

test("a card of nobody, an address that is not a number and a card without a version are the same page", async () => {
  const { rows: [bare] } = await sql<{ id: string }>`SELECT printing_id::text AS id FROM catalog.printing WHERE collector_number = 'MRD-999'`.execute(db);
  for (const printingId of ["999999999", bare!.id]) {
    expect(await cardPage.head(who, { printingId })).toEqual(refused("notFound"));
    expect(await cardPage.prices(who, { printingId, days: 30 })).toEqual(refused("notFound"));
  }
  expect(await cardPage.copies(who, { printingId: "999999999" })).toEqual(refused("notFound"));
  expect(await cardPage.movements(who, { printingId: "999999999" })).toEqual(refused("notFound"));
  expect(await cardPage.otherPrintings(who, { printingId: "999999999" })).toEqual(refused("notFound"));
  expect(await cardPage.head(who, { printingId: "abc" })).toMatchObject({ ok: false, error: { code: "invalidInput" } });
});

describe("the head", () => {
  test("has the names, the pictures and the artist, and the versions in the order of every screen", async () => {
    const { printingId } = await version("LOB-005", "first");
    await asOwner(async (owner) => {
      await owner.query("UPDATE catalog.printing_i18n SET image_large_url = 'https://example.org/' || lang_code WHERE printing_id = $1", [printingId]);
      await owner.query("UPDATE catalog.printing SET artist = 'Somebody' WHERE printing_id = $1", [printingId]);
    });
    const page = await head(printingId);
    expect(page).toMatchObject({ printing: { printingId, name: { text: "Dark Magician", lang: "en" } }, otherName: { text: "Mago Nero", lang: "it" }, pictures: ["en", "it"], artist: "Somebody", wishes: 0 });
    const { versions } = done(await catalogue.versions(who, { printingId })).data;
    expect(page.versions.map(({ variantId }) => variantId)).toEqual(versions.map(({ variantId }) => variantId));
    expect(page.versions.map(({ copies, alert }) => [copies, alert])).toEqual([[0, null], [0, null]]);
  });

  test("opens on the first version that is owned, and otherwise on the first", async () => {
    const [first, unlimited] = [await version("LOB-005", "first"), await version("LOB-005", "unlimited")];
    expect((await head(first.printingId)).firstVersion).toBe(first.variantId);
    await own(who, unlimited.variantId, 2, { lang: "en" });
    await own(who, unlimited.variantId, 1, { lang: "it", condition: "PL" });
    const page = await head(first.printingId);
    expect(page.firstVersion).toBe(unlimited.variantId);
    expect(page.versions.map(({ variantId, copies }) => [variantId, copies])).toEqual([[first.variantId, 0], [unlimited.variantId, 3]]);
  });

  test("counts the wishes for any version, and says the state of the alert also when it was reached", async () => {
    const [first, unlimited] = [await version("LOB-005", "first"), await version("LOB-005", "unlimited")];
    await wish(who, { printingId: first.printingId });
    await wish(who, { printingId: first.printingId, variantId: unlimited.variantId, copies: 2 });
    done(await wishes.createAlert(who, call({ variantId: first.variantId, direction: "above", threshold: euro(100) })));
    done(await wishes.createAlert(who, call({ variantId: unlimited.variantId, direction: "below", threshold: euro(1) })));
    await check();
    const page = await head(first.printingId);
    expect(page.wishes).toBe(3);
    expect(page.versions.map(({ alert }) => alert)).toEqual(["reached", "waiting"]);
  });

  test("shows a card that the source has taken away", async () => {
    expect((await head((await version("NECH-EN099")).printingId)).printing).toMatchObject({ number: "NECH-EN099" });
  });
});

describe("the facts", () => {
  const nothing = { type: null, race: null, attribute: null, level: null, attack: null, defence: null };
  test.each([
    ["a monster", { frame: "effect", atk: 2500, def: 2100, level: 7, attribute: "DARK", race: "Spellcaster" }, { race: "Spellcaster", attribute: "DARK", level: { kind: "level", value: 7 }, attack: "2500", defence: "2100" }],
    ["an attack that is not a number", { atk: -1, def: 0, level: 0 }, { level: { kind: "level", value: 0 }, attack: "?", defence: "0" }],
    ["the levels of an Xyz monster are ranks", { frame: "xyz_pendulum", level: 6 }, { level: { kind: "rank", value: 6 } }],
    ["a Link monster", { frame: "link", link: 2, level: 0, atk: 800, def: -1 }, { level: { kind: "link", value: 2 }, attack: "800" }],
    ["a spell", { frame: "spell", race: "Quick-Play" }, { race: "Quick-Play" }],
  ])("Yu-Gi-Oh!: %s", (_, attributes, expected) => expect(factsOf("yugioh", null, attributes)).toEqual({ game: "yugioh", ...nothing, ...expected }));

  test.each([
    ["a Pokémon", { hp: 60, stage: "Basic", types: ["Lightning"] }, { stage: "Basic", hp: 60, energies: ["Lightning"] }],
    ["a Trainer", { hp: 0 }, { stage: null, hp: null, energies: [] }],
  ])("Pokémon: %s", (_, attributes, expected) => expect(factsOf("pokemon", "", attributes)).toEqual({ game: "pokemon", type: null, ...expected }));

  test.each([
    ["a creature", { mana_cost: "{1}{R}", power: "1+*", toughness: "2" }, { manaCost: "{1}{R}", power: "1+*", toughness: "2" }],
    ["a land costs nothing", { mana_cost: "" }, { manaCost: null, power: null, toughness: null }],
    ["two faces", { faces: [{ mana_cost: "{2}{U}", power: "3", toughness: "2" }, { mana_cost: "", power: "5", toughness: "5" }] }, { manaCost: "{2}{U}", power: "3", toughness: "2" }],
  ])("Magic: %s", (_, attributes, expected) => expect(factsOf("magic", "Creature", attributes)).toEqual({ game: "magic", type: "Creature", ...expected }));
});

describe("the prices", () => {
  /** A saved price for each day between two, both included, with the price of the number of the day. */
  const save = (variantId: string, from: number, to: number, { currency = "EUR", source = "cardmarket", more = 0 } = {}) =>
    asOwner((owner) => owner.query(
      `INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, metric, reference_price)
       SELECT $1, source_id, current_date - n, $4, 'trend', n + 10 + $6 FROM ingest.source, generate_series($3::int, $2::int) n WHERE code = $5`, [variantId, from, to, currency, source, more]));
  let count = 0;
  const fresh = async (released: number, versions: Card["versions"] = { normal: 10 }) => {
    const code = `P${++count}`;
    await addCards({ game: "magic", code, slug: `prices-${count}`, name: `Prices ${count}`, released, cards: [{ number: "1", name: `Priced ${count}`, versions }] });
    return version(`${code} 1`);
  };

  test("a whole period has its first day, its last one, and how much it changed", async () => {
    const card = await fresh(-4000);
    await save(card.variantId, 500, 0);
    await own(who, card.variantId, 1, { daysAgo: 450 });
    const history = (await lineOf(card.variantId, card.printingId, 365))!;
    expect(history.points).toHaveLength(366);
    expect([history.points[0], history.points.at(-1)]).toEqual([{ day: ago(365), price: "375.00" }, { day: ago(0), price: "10.00" }]);
    expect(history).toMatchObject({ low: "10.00", high: "375.00", startsWith: "period" });
    expect(history.change).toBeCloseTo(10 / 375 - 1, 10);
    expect((await lineOf(card.variantId, card.printingId, 7))!.points).toHaveLength(8);
  });

  test("a card starts on the day of its release, and says it", async () => {
    const card = await fresh(-12);
    await save(card.variantId, 20, 0);
    await own(who, card.variantId, 1, { daysAgo: 20 });
    const history = (await lineOf(card.variantId, card.printingId))!;
    expect([history.points[0]!.day, history.startsWith]).toEqual([ago(12), "release"]);
  });

  test("the line of each person starts on their own day, and does not say when somebody else had the card", async () => {
    const card = await fresh(-4000);
    await save(card.variantId, 100, 0);
    const other = await newPerson();
    await own(who, card.variantId, 1, { daysAgo: 10 });
    await own(other, card.variantId, 1, { daysAgo: 25 });
    for (const [person, days] of [[who, 10], [other, 25]] as const) {
      const history = (await lineOf(card.variantId, card.printingId, 90, person))!;
      expect([history.points.length, history.points[0]!.day, history.startsWith]).toEqual([days + 1, ago(days), "firstPrice"]);
    }
  });

  test("one saved day is one point without a change", async () => {
    const card = await fresh(-4000);
    await save(card.variantId, 0, 0);
    await own(who, card.variantId, 1, { daysAgo: 3 });
    expect(await lineOf(card.variantId, card.printingId)).toEqual({ points: [{ day: ago(0), price: "10.00" }], low: "10.00", high: "10.00", change: null, startsWith: "firstPrice" });
  });

  test("only the owned versions with a price of today have a line, and every version has its price", async () => {
    const card = await fresh(-4000, { normal: 10, foil: 20, etched: null });
    const [foil, etched] = [await version(`P${count} 1`, "foil"), await version(`P${count} 1`, "etched")];
    for (const { variantId } of [card, foil, etched]) await save(variantId, 5, 0);
    await own(who, card.variantId, 1, { daysAgo: 5 });
    await own(who, etched.variantId, 1, { daysAgo: 5 });
    const sold = await own(who, foil.variantId, 1, { daysAgo: 5 });
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (${sold}, -1, 'sale')`.execute(db);
    const all = await pricesOf(card.printingId);
    expect(all.map(({ price, history }) => [price, history?.points.length ?? null])).toEqual([["10.00", 6], ["20.00", null], [null, null]]);
    const { versions } = done(await copies.form(who, { printingId: card.printingId })).data;
    expect(all.map(({ variantId, price }) => [variantId, price])).toEqual(versions.map(({ variantId, price }) => [variantId, price]));
  });

  test("one line has one source and one currency, and a day without a rate has no point", async () => {
    const card = await fresh(-4000);
    await save(card.variantId, 6, 3, { source: "tcgplayer", currency: "USD", more: 1000 });
    await save(card.variantId, 8, 0);
    await own(who, card.variantId, 1, { daysAgo: 30 });
    expect((await lineOf(card.variantId, card.printingId))!.points.map(({ price }) => price)).toEqual(["18.00", "17.00", "16.00", "15.00", "14.00", "13.00", "12.00", "11.00", "10.00"]);
    const dollars: Viewer = { ...who, currency: "USD" };
    expect((await lineOf(card.variantId, card.printingId, 30, dollars))!.points).toHaveLength(9);
    await asOwner(async (owner) => {
      const { rows } = await owner.query("DELETE FROM market.exchange_rate WHERE rate_on <= current_date - 6 RETURNING *");
      try {
        expect((await lineOf(card.variantId, card.printingId, 30, dollars))!.points.map(({ day }) => day)).toEqual([5, 4, 3, 2, 1, 0].map(ago));
      } finally {
        await owner.query("INSERT INTO market.exchange_rate SELECT * FROM jsonb_populate_recordset(NULL::market.exchange_rate, $1)", [JSON.stringify(rows)]);
      }
    });
  });
});

describe("the copies", () => {
  test("go by version, language and condition, with their value, their place and their collections", async () => {
    const [first, unlimited] = [await version("LOB-005", "first"), await version("LOB-005", "unlimited")];
    const { placeId: box } = done(await places.create(who, call({ name: "Box", kind: "box" }))).data.place;
    const { placeId: binder } = done(await places.create(who, call({ name: "Binder", kind: "binder" }))).data.place;
    const kinds = [
      await own(who, unlimited.variantId, 1, { lang: "it", condition: "MT" }), await own(who, first.variantId, 1, { lang: "en", condition: "PL" }),
      await own(who, first.variantId, 2, { lang: "en", condition: "NM" }), await own(who, first.variantId, 4, { lang: "it", condition: "GD" }),
    ];
    const [zebra, apples] = [await make(who, "zebra"), await make(who, "Apples")];
    done(await collections.update(who, call({ collectionId: apples, placeId: binder })));
    await put(who, zebra, [kinds[2]!, 1]);
    await put(who, apples, [kinds[2]!, 1], [kinds[3]!, 2]);
    done(await places.putAway(who, call({ holdingIds: kinds, placeId: box, note: "row 2" })));
    const page = await copiesOf(first.printingId);
    const row = page.holdings.map(({ version: { variantId }, lang, condition, copies, free, value }) => [variantId === first.variantId ? "first" : "unlimited", lang, condition, copies, free, value]);
    expect(row).toEqual([["first", "it", "GD", 4, 2, "1400.00"], ["first", "en", "NM", 2, 0, "700.00"], ["first", "en", "PL", 1, 1, "350.00"], ["unlimited", "it", "MT", 1, 1, "40.00"]]);
    expect(page).toMatchObject({ copies: 8, free: 4, value: { value: "2490.00", priced: 8, unpriced: 0 }, hasCollections: true, past: [] });
    expect(page.holdings[1]).toMatchObject({
      place: null, averagePaid: null, photos: [],
      collections: [{ collectionId: apples, name: "Apples", copies: 1, place: { placeId: binder, name: "Binder", kind: "binder" } }, { collectionId: zebra, name: "zebra", copies: 1, place: null }],
    });
    expect(page.holdings[0]).toMatchObject({ place: { placeId: box, name: "Box", kind: "box", note: "row 2" }, collections: [{ collectionId: apples, copies: 2 }] });
    expect(page.takenBy.map(({ name }) => name)).toEqual(["Apples", "zebra"]);
    const { items } = done(await cards.list(who, { filters: { query: "LOB-005" } })).data;
    expect(items.reduce((sum, { copies }) => sum + copies, 0)).toBe(8);
  });

  test("the average paid is of the copies that are still there, and one without a price does not lower it", async () => {
    const { variantId, printingId } = await version("LOB-005", "first");
    await add(who, variantId, { kind: "purchase", price: { amount: "10.00", currency: "EUR" }, day: ago(9) });
    await add(who, variantId, { kind: "purchase", price: { amount: "20.00", currency: "EUR" }, day: ago(8) });
    await add(who, variantId, { kind: "gift", day: ago(7) });
    expect((await copiesOf(printingId)).holdings.map(({ copies, averagePaid }) => [copies, averagePaid])).toEqual([[3, "15.00"]]);
  });

  test("a card without a price is not worth zero, and a card of nobody has no rows", async () => {
    const { variantId, printingId } = await version("SVP SWSH020", "holo staff+worlds-2019");
    expect(await copiesOf(printingId)).toEqual({ copies: 0, free: 0, value: { value: "0.00", priced: 0, unpriced: 0 }, holdings: [], past: [], takenBy: [], hasCollections: false });
    await own(who, variantId, 2);
    expect(await copiesOf(printingId)).toMatchObject({ copies: 2, value: { priced: 0, unpriced: 2 }, holdings: [{ value: null }] });
  });

  test("the photos of a kind that is gone are still shown, and are in its row when a copy is there again", async () => {
    const { variantId, printingId } = await version("LOB-005", "first");
    const { holdingId } = await add(who, variantId, { day: ago(3) });
    await sql`INSERT INTO portfolio.holding_photo (holding_id, file_name) SELECT ${holdingId}, ${who.userId} || '-' || gen_random_uuid() || '.jpg' FROM generate_series(1, 2)`.execute(db);
    const { photos } = (await copiesOf(printingId)).holdings[0]!;
    expect(photos).toHaveLength(2);
    done(await copies.remove(who, call({ holdingId, quantity: 1, kind: "sale" })));
    expect(await copiesOf(printingId)).toMatchObject({ copies: 0, holdings: [], past: [{ holdingId, lang: "it", condition: "NM", photos }] });
    await add(who, variantId);
    expect(await copiesOf(printingId)).toMatchObject({ holdings: [{ holdingId, copies: 1, photos }], past: [] });
  });
});

describe("the movements", () => {
  test("are of every version, the newest first, also of the copies that are gone, and only of this person", async () => {
    const [first, unlimited] = [await version("LOB-005", "first"), await version("LOB-005", "unlimited")];
    const { holdingId } = await add(who, first.variantId, { day: ago(9) });
    await add(who, unlimited.variantId, { day: ago(5), quantity: 2 });
    await add(who, (await version("LOB-001", "first")).variantId);
    const { changeId } = done(await copies.remove(who, call({ holdingId, quantity: 1, kind: "sale", day: ago(2) })));
    const { items, total, pages } = await movementsOf(first.printingId);
    expect([total, pages]).toEqual([3, 1]);
    expect(items.map(({ day, change, kind, copy }) => [day, change, kind, copy.variantId])).toEqual([
      [ago(2), -1, "sale", first.variantId], [ago(5), 2, "pack", unlimited.variantId], [ago(9), 1, "pack", first.variantId]]);
    expect(items[0]!.copy).not.toHaveProperty("printing");
    await takeBack(who, changeId);
    expect((await movementsOf(first.printingId)).total).toBe(2);
  });

  test("come in pages of sixty, and a page after the last one is empty and knows the total", async () => {
    const { variantId, printingId } = await version("LOB-005", "first");
    const holdingId = await own(who, variantId);
    await sql`INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) SELECT ${holdingId}, 1, 'pack', current_date - n FROM generate_series(1, 60) n`.execute(db);
    const [one, two, nine] = [await movementsOf(printingId), await movementsOf(printingId, 2), await movementsOf(printingId, 9)];
    expect([one, two, nine].map(({ items, page, pages, total }) => [items.length, page, pages, total])).toEqual([[60, 1, 2, 61], [1, 2, 2, 61], [0, 9, 2, 61]]);
    expect(two.items[0]!.day).toBe(ago(60));
  });
});

describe("the other printings", () => {
  const codes = async (printingId: string) => (await othersOf(printingId)).items.map(({ printing }) => `${printing.set.code} ${printing.number}`);

  test("are the ones of the same card, the newest first, without this one and without the withdrawn ones", async () => {
    const { printingId } = await version("LOB-005", "first");
    const { variantId } = await version("DB1-EN102");
    await own(who, variantId, 3);
    const { items, total } = await othersOf(printingId);
    expect(items.map(({ printing, price, copies }) => [printing.number, price, copies])).toEqual([
      ["CHIM-EN053", "7.00", 0], ["CHIM-EN053", "11.00", 0], ["DB1-EN102", "9.00", 3], ["LOB-EN005", "38.00", 0]]);
    expect(total).toBe(4);
    await asOwner((owner) => owner.query("UPDATE catalog.printing SET retired_on = current_date WHERE collector_number = 'DB1-EN102'"));
    expect((await othersOf(printingId)).total).toBe(3);
    await asOwner((owner) => owner.query("UPDATE catalog.printing SET retired_on = NULL WHERE collector_number = 'DB1-EN102'"));
  });

  test("of Pokémon are the ones with the same English name", async () => {
    expect(await codes((await version("BS 58", "unlimited")).printingId)).toEqual(["MEW 173/165", "LOR:TG TG12", "SVP SWSH020"]);
    expect(await codes((await version("MEW 173")).printingId)).toContain("BS 58/102");
  });

  test("a price is the one of the first version, and a card with only one printing has none", async () => {
    const { printingId } = await version("LOB-001", "first");
    const { items } = await othersOf(printingId);
    expect(items.map(({ printing: { number }, price }) => [number, price])).toEqual([["TMRW-EN001", null], ["JUMP-EN001", "20.00"]]);
    expect(await othersOf((await version("MRD-127", "first")).printingId)).toEqual({ items: [], page: 1, pages: 1, total: 0 });
  });

  test("a land with three hundred printings comes in pages", async () => {
    const name = "Many Lands";
    await addCards({
      game: "magic", code: "LAND", slug: "lands", name: "Lands", released: "2020-01-01", cards: Array.from({ length: 300 }, (_, i) => ({ number: String(300 - i), name, versions: { normal: i + 1 } })),
    });
    const { printingId } = await version("LAND 300");
    const pages = [];
    for (let page = 1; page <= 5; page++) pages.push(await othersOf(printingId, page));
    expect(pages.map(({ items, pages, total }) => [items.length, pages, total])).toEqual([[60, 5, 299], [60, 5, 299], [60, 5, 299], [60, 5, 299], [59, 5, 299]]);
    expect(pages.flatMap(({ items }) => items.map(({ printing }) => Number(printing.number)))).toEqual(Array.from({ length: 299 }, (_, i) => i + 1));
  });
});

test("what one person reads never has something of another one", async () => {
  const { printingId } = await version("LOB-005", "first");
  await setPrice((await version("LOB-005", "first")).variantId, 350);
  const [his, hers] = await Promise.all([mario, anna].map(async (one) => done(await cardPage.copies(one, { printingId })).data));
  expect([his!.copies, hers!.copies]).toEqual([4, 5]);
  const ids = (one: typeof his) => one!.holdings.flatMap(({ holdingId, collections: inside, photos }) => [holdingId, ...inside.map(({ collectionId }) => `c${collectionId}`), ...photos.map(({ photoId }) => `p${photoId}`)]);
  expect(ids(his).filter((id) => ids(hers).includes(id))).toEqual([]);
});
