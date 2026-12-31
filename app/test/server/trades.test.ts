import { beforeAll, describe, expect, test, vi } from "vitest";
import { undo } from "@/server/changes/changes.ts";
import * as collections from "@/server/collections/collections.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import * as trades from "@/server/trades/trades.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { make, put, twoExpansions } from "./collections.help.ts";
import { anna, call, done, mario, newPerson, own, refused } from "./help.ts";
import { expectBack, tablesOf } from "./tables.ts";
import { cents, everyPage, expected, offeredBy } from "./trades.help.ts";
import { setPrice } from "./wishes.help.ts";

let magic: Awaited<ReturnType<typeof twoExpansions>>["magic"];
let pokemon: Awaited<ReturnType<typeof twoExpansions>>["pokemon"];
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});

type Filters = Parameters<typeof trades.list>[1];
const keeping = (who: Viewer, keepCopies: number): Viewer => ({ ...who, settings: { ...who.settings, keepCopies } });
const listed = async (who: Viewer, input: Filters = {}) => done(await trades.list(who, input)).data;
const summary = async (who: Viewer, input: Omit<Filters, "page"> = {}) => done(await trades.summary(who, input)).data;
const text = async (who: Viewer, input: Omit<Filters, "page"> = {}) => done(await trades.text(who, input)).data;
const leftOut = async (who: Viewer, input: Parameters<typeof trades.leftOut>[1] = {}) => done(await trades.leftOut(who, input)).data;
const takeBack = (who: Viewer, changeId: string | null) => undo(who, call({ changeId: changeId! }));
const leave = async (who: Viewer, variantId: string) => done(await trades.leaveOut(who, call({ variantId }))).changeId;
const back = async (who: Viewer, variantId: string) => done(await trades.putBack(who, call({ variantId }))).changeId;
/** "PO 1, NM 2" */
const short = ({ offers }: { offers: { condition: string; copies: number }[] }) => offers.map(({ condition, copies }) => `${condition} ${copies}`).join(", ");

// ---------- which copies ----------

test("the worst condition goes first, and a copy in a collection never does", async () => {
  const who = await newPerson();
  const { variantId } = await magic(1);
  const near = await own(who, variantId, 3, { condition: "NM" });
  await own(who, variantId, 1, { condition: "PL" });
  await own(who, variantId, 1, { condition: "GD" });
  await put(who, await make(who, "Kept"), [near, 2]);
  const { items: [row] } = await listed(keeping(who, 2));
  expect(row).toMatchObject({ owned: 5, free: 3, value: "3.00", offers: [{ lang: "it", condition: "PL", copies: 1, price: "1.00" }, { condition: "GD" }, { condition: "NM", copies: 1 }] });
  expect((await listed(keeping(who, 3))).items.map(short)).toEqual(["PL 1, GD 1"]);
  expect((await listed(keeping(who, 1))).items.map(short)).toEqual(["PL 1, GD 1, NM 1"]);
  expect((await summary(keeping(who, 1))).blocked).toBe(1);
  expect(await summary(keeping(who, 2))).toMatchObject({ value: { value: "3.00", priced: 3 }, versions: 1, blocked: 0 });
});

test("copies beyond the number to keep that are all in collections are only counted", async () => {
  const who = await newPerson();
  const { variantId } = await magic(2);
  const holding = await own(who, variantId, 3);
  await put(who, await make(who, "All of them"), [holding, 3]);
  expect(await summary(who)).toEqual({ value: { value: "0.00", priced: 0, unpriced: 0 }, versions: 0, blocked: 2, languages: [], leftOut: 0, owns: { here: true, anywhere: true } });
  expect(await summary(who, { game: "pokemon" })).toMatchObject({ blocked: 0, owns: { here: false, anywhere: true } });
  expect(await summary(await newPerson())).toMatchObject({ owns: { here: false, anywhere: false } });
  await leave(who, variantId);
  expect(await summary(who)).toMatchObject({ blocked: 0, leftOut: 0 }); // left out, but it would not be offered anyway
  expect(await listed(who)).toEqual({ items: [], page: 1, pages: 1, total: 0 });
});

test("for each version as many copies as the query of the documents says, with every number to keep", async () => {
  for (const who of [mario, anna]) {
    for (const keep of [1, 2, 3, 4]) expect(await offeredBy(keeping(who, keep)), `${who.userName} keeps ${keep}`).toEqual(await expected(who, keep));
    expect(Object.keys(await expected(who, 1)).length).toBeGreaterThan(0);
  }
});

test("the same for random copies in many languages, conditions and collections", async () => {
  const who = await newPerson();
  const cards = await Promise.all(Array.from({ length: 12 }, (_, i) => magic(i + 1)));
  const binder = await make(who, "Some");
  let x = 11;
  const below = (n: number) => (x = (x * 48271) % 2147483647) % n;
  for (const { variantId } of cards) {
    for (const condition of ["MT", "NM", "EX", "GD", "PL", "PO"]) {
      if (below(2)) continue;
      const copies = 1 + below(4);
      const holding = await own(who, variantId, copies, { lang: ["it", "en", "ja"][below(3)]!, condition });
      if (below(2)) await put(who, binder, [holding, 1 + below(copies)]);
    }
  }
  for (const keep of [1, 2, 3, 4]) {
    const viewer = keeping(who, keep);
    expect(await offeredBy(viewer)).toEqual(await expected(who, keep));
    // The language only hides rows of the same choice.
    const all = await everyPage(viewer);
    for (const lang of ["it", "en", "ja"] as const) {
      const some = all.flatMap(({ offers, ...row }) => (offers.some((offer) => offer.lang === lang) ? [{ ...row, offers: offers.filter((offer) => offer.lang === lang) }] : []));
      const filtered = await everyPage(viewer, { lang });
      expect(filtered.map(({ version: { variantId }, offers }) => [variantId, offers]).sort()).toEqual(some.map(({ version: { variantId }, offers }) => [variantId, offers]).sort());
      const [whole, part] = [await summary(viewer), await summary(viewer, { lang })];
      expect([part.languages, part.blocked, part.leftOut, part.owns]).toEqual([whole.languages, whole.blocked, whole.leftOut, whole.owns]);
    }
  }
});

// ---------- the readings ----------

test("the price is the one of the language and the condition of each copy, and a version without prices comes last", async () => {
  const who = await newPerson();
  const [card, plain, unpriced] = [await magic(20), await magic(30), await magic(24)];
  await setPrice(unpriced.variantId, null);
  await asOwner((owner) => owner.query(`
    INSERT INTO market.price_current (variant_id, source_id, currency, lang_code, condition_code, metric, reference_price, captured_on)
    SELECT variant_id, source_id, currency, 'ja', 'PO', metric, 3, captured_on FROM market.price_current WHERE variant_id = $1`, [card.variantId]));
  await own(who, card.variantId, 1, { lang: "ja", condition: "PO" });
  await own(who, card.variantId, 2, { lang: "en" });
  await own(who, plain.variantId, 2);
  await own(who, unpriced.variantId, 3);
  const { items } = await listed(who);
  expect(items.map(({ version: { variantId }, value }) => [variantId, value])).toEqual([[plain.variantId, "30.00"], [card.variantId, "23.00"], [unpriced.variantId, null]]);
  expect(items[1]!.offers).toEqual([{ lang: "ja", condition: "PO", copies: 1, price: "3.00" }, { lang: "en", condition: "NM", copies: 1, price: "20.00" }]);
  expect(await summary(who)).toMatchObject({ value: { value: "53.00", priced: 3, unpriced: 2 }, versions: 3, languages: ["it", "en", "ja"] });
  expect((await listed(who, { lang: "ja" })).items).toMatchObject([{ value: "3.00", owned: 3, free: 3, offers: [{ lang: "ja" }] }]);
  expect((await summary({ ...who, currency: "USD" })).value.value).toBe("58.30");
});

test("list, summary and text are the same copies, with the same value", async () => {
  for (const who of [mario, anna]) {
    for (const input of [{}, { game: "yugioh" as const }, { lang: "it" as const }, { game: "magic" as const, lang: "en" as const }]) {
      const [rows, { value, versions }, { sets, value: worth, left }] = [await everyPage(who, input), await summary(who, input), await text(who, input)];
      const lines = sets.flatMap((set) => set.lines);
      const copies = value.priced + value.unpriced;
      expect(rows).toHaveLength(versions);
      expect(rows.flatMap(({ offers }) => offers).reduce((sum, offer) => sum + offer.copies, 0)).toBe(copies);
      expect(lines.reduce((sum, line) => sum + line.copies, 0)).toBe(copies);
      expect([worth, left]).toEqual([value, 0]);
      // Each amount is rounded on its own.
      expect(Math.abs(rows.reduce((sum, row) => sum + cents(row.value), 0) - cents(value.value))).toBeLessThanOrEqual(rows.length);
      expect(Math.abs(lines.reduce((sum, line) => sum + line.copies * cents(line.price), 0) - cents(value.value))).toBeLessThanOrEqual(copies);
    }
  }
});

test("the text goes by game, release, set and number, with the code in the language of the copy", async () => {
  const who = await newPerson();
  await addCards(
    { game: "yugioh", code: "TXT", name: "Text cards", slug: "text-cards", it: "Carte di testo", released: "2010-01-01", cards: [
      { number: "TXT-EN010", name: "Ten", it: "Dieci", itCode: "TXT-IT010", rarity: "Common", versions: { first: 1, unlimited: 2 } },
      { number: "TXT-EN002", name: "Two", rarity: "Common", versions: { first: 1 } }] },
    { game: "magic", code: "OLD", name: "Older", slug: "older", released: "1999-01-01", cards: [{ number: "7", name: "Old one", versions: { normal: 1 } }] });
  const [first, unlimited, two] = [await version("TXT-EN010", "first"), await version("TXT-EN010", "unlimited"), await version("TXT-EN002")];
  for (const [{ variantId }, words] of [[first, {}], [first, { condition: "PL", lang: "en" }], [unlimited, { lang: "de" }], [two, {}], [await magic(10), {}], [await magic(9), {}], [await version("OLD 7"), {}], [await pokemon(2), {}]] as const)
    await own(who, variantId, 2, words);
  const { sets, left } = await text(who);
  expect(left).toBe(0);
  expect(sets.map(({ game, name, lines }) => [game, name.text, lines.map(({ code, condition, lang, copies, version: { edition } }) => [code, edition, condition, lang, copies].join(" "))])).toEqual([
    ["yugioh", "Text cards", ["TXT-EN002 first NM it 1", "TXT-EN010 first PL en 2", "TXT-IT010 first NM it 1", "TXT-EN010 unlimited NM de 1"]],
    ["pokemon", "Pocket cards", ["PP 2 none NM it 1"]],
    ["magic", "Older", ["OLD 7 none NM it 1"]],
    ["magic", "Many cards", ["MM 9 none NM it 1", "MM 10 none NM it 1"]]]);
  const italian = (await text({ ...who, language: "it" }, { game: "yugioh" })).sets[0]!;
  expect(italian.name).toEqual({ text: "Carte di testo", lang: "it" });
  // A copy in a language whose code nobody knows has the usual one, which is the one of the interface.
  expect(italian.lines.map(({ code, name }) => [code, name.text])).toEqual([["TXT-EN002", "Two"], ["TXT-EN010", "Dieci"], ["TXT-IT010", "Dieci"], ["TXT-IT010", "Dieci"]]);
});

// ---------- the versions left out ----------

describe("a version left out", () => {
  test("is in no list, total or text, and waits among the ones left out while it would be offered", async () => {
    const [who, other] = [await newPerson(), await newPerson()];
    const [a, b, foil, kept] = [await magic(1), await magic(2), await magic(1, "foil"), await magic(3)];
    for (const { variantId } of [a, b, foil]) for (const person of [who, other]) await own(person, variantId, 2);
    await own(who, kept.variantId, 1);
    for (const { variantId } of [foil, b, kept, a]) await leave(who, variantId);
    expect(await listed(who)).toMatchObject({ total: 0 });
    expect(await text(who)).toEqual({ sets: [], value: { value: "0.00", priced: 0, unpriced: 0 }, left: 0 });
    expect(await summary(who)).toMatchObject({ versions: 0, languages: [], leftOut: 3 });
    const { items, total } = await leftOut(who);
    expect([total, (await leftOut(who, { game: "pokemon" })).total, (await leftOut(who, { page: 2 })).items]).toEqual([3, 0, []]);
    expect(items.map(({ printing, version: { finish } }) => [printing.name.text, finish])).toEqual([["Wizard a 1", "normal"], ["Wizard a 1", "foil"], ["Wizard h 2", "normal"]]);
    expect(await listed(other)).toMatchObject({ total: 3 });
    expect(await leftOut(other)).toMatchObject({ total: 0 });
    await back(who, a.variantId);
    expect((await listed(who)).items.map(({ version: { variantId } }) => variantId)).toEqual([a.variantId]);
  });

  test("pressing twice changes nothing, and has nothing to take back", async () => {
    const who = await newPerson();
    const { variantId } = await magic(1);
    expect(await back(who, variantId)).toBeNull();
    const first = await leave(who, variantId);
    expect(await leave(who, variantId)).toBeNull();
    done(await takeBack(who, first));
    expect((await tablesOf(who)).trade_exclusion).toEqual([]);
    expect(await trades.leaveOut(who, call({ variantId: "999999999" }))).toEqual(refused("notFound"));
    expect(await back(who, "999999999")).toBeNull();
  });

  test("goes back to the start with the undos in every order", async () => {
    const { variantId } = await magic(1);
    for (const outAtTheStart of [false, true]) {
      for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
        const who = await newPerson();
        if (outAtTheStart) await sql`INSERT INTO portfolio.trade_exclusion (user_id, variant_id) VALUES (${who.userId}, ${variantId})`.execute(db);
        const before = await tablesOf(who);
        const steps = outAtTheStart ? [back, leave, back] : [leave, back, leave];
        const changes: (string | null)[] = [];
        for (const step of steps) changes.push(await step(who, variantId));
        for (const i of order) done(await takeBack(who, changes[i]!));
        expectBack(await tablesOf(who), before);
      }
    }
  });

  test("cannot come back when an import has deleted the version", async () => {
    const who = await newPerson();
    await addCards({ game: "magic", code: "GO", name: "Goes", slug: "goes", released: "2020-01-01", cards: [{ number: "1", name: "Goes away", versions: { normal: 1 } }] });
    const { variantId } = await version("GO 1");
    await leave(who, variantId);
    const changeId = await back(who, variantId);
    await asOwner((owner) => owner.query("DELETE FROM catalog.printing_variant WHERE variant_id = $1", [variantId]));
    expect(await takeBack(who, changeId)).toEqual(refused("undoRefused", { reason: "missing", copies: null, collections: [] }));
  });
});

test("a free copy that goes in a collection is offered no more", async () => {
  const who = await newPerson();
  const holding = await own(who, (await magic(4)).variantId, 2);
  expect((await listed(who)).items.map(short)).toEqual(["NM 1"]);
  const collectionId = await make(who, "Both");
  done(await collections.putIn(who, call({ collectionId, cards: [{ holdingId: holding, quantity: 2 }] })));
  expect((await listed(who)).total).toBe(0);
});
