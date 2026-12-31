// The expansions: the list, the progress, the page of one with its missing cards, and the reminder (WU-49, steps 2 to 6).
import { beforeAll, expect, test, vi } from "vitest";
import type { z } from "zod";
import type * as contracts from "@/contracts/sets.ts";
import * as cards from "@/server/cards/cards.ts";
import { undo } from "@/server/changes/changes.ts";
import * as collections from "@/server/collections/collections.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { nearestToComplete } from "@/server/sets/progress.ts";
import { setRows } from "@/server/sets/rows.ts";
import * as sets from "@/server/sets/sets.ts";
import { self } from "@/server/subject.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import type { Set as Expansion } from "../database/catalogue.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { make, put } from "./collections.help.ts";
import { anna, call, done, gone, mario, newPerson, own, person, refused } from "./help.ts";
import { expectBack, tablesOf } from "./tables.ts";
import { listed as wishlist, wish } from "./wishes.help.ts";

type CountBy = z.output<typeof contracts.CountBy>;
const WAYS: CountBy[] = ["place", "version"];
const GAMES = [null, "yugioh", "pokemon", "magic"] as const;

/** Every case of a place in seven codes. The source counts eight cards and lists five. */
const HAND: Expansion = {
  game: "yugioh", code: "HAND", slug: "made-by-hand", name: "Made by Hand", it: "Fatta a Mano", released: "2020-05-05", count: 8, cards: [
    { number: "HAND-EN001", name: "Alpha Beast", rarity: "Common", versions: { first: 1, unlimited: null } },
    { number: "HAND-EN002", name: "Beta Beast", rarity: "Common", versions: { first: 2 } },
    { number: "HAND-EN002", name: "Beta Beast", rarity: "Secret Rare", versions: { first: 20 } },
    { number: "HAND-EN003", name: "Gamma Beast", rarity: "Common", versions: { first: 3 } },
    { number: "HAND-E003", name: "Gamma Beast", rarity: "Common", versions: { first: 2.5 }, retired: true },
    { number: "HAND-EN004", name: "Delta Beast", rarity: "Common", versions: { first: 4 }, retired: true },
    { number: "HAND-EN005", name: "Epsilon Beast", rarity: "Common", versions: { first: null } },
    { number: "HAND-EN006", name: "Zeta Beast", rarity: "Common", versions: { first: 6 } },
  ],
};
/** They have no other code or number that the source still lists, so they fill no place. */
const ONLY_WITHDRAWN = ["Delta Beast", "The Forgotten Challenger", "Showdown of the Skalds"];
const beast = (n: number) => ({ number: String(n), name: `Card ${n}`, rarity: "Common", versions: { normal: n } });

let hand: string;
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await addCards(HAND);
  hand = (await version("HAND-EN005")).setId;
});

const idOf = async (slug: string) => (await sql<{ id: string }>`SELECT set_id::text AS id FROM catalog.card_set WHERE slug = ${slug}`.execute(db)).rows[0]!.id;
const listOf = async (who: Viewer, input: z.input<typeof contracts.list.input>) => done(await sets.list(who, input)).data;
const factsOf = async (who: Viewer, setId: string) => done(await sets.one(who, { setId })).data;
const completionOf = async (who: Viewer, setId: string, countBy: CountBy = "place") => done(await sets.completion(who, { setId, countBy })).data;
const checklistOf = async (who: Viewer, setId: string, input: Partial<z.input<typeof contracts.checklist.input>> = {}) => done(await sets.checklist(who, { setId, ...input })).data;
const takeBack = (who: Viewer, changeId: string | null) => undo(who, call({ changeId: changeId! }));
const missing = refused("undoRefused", { reason: "missing", copies: null, collections: [] });

/** All the rows of a list, page after page. */
async function everyRow<Row>(read: (page: number) => Promise<{ items: Row[]; pages: number; total: number }>): Promise<Row[]> {
  const first = await read(1);
  const rows = [...first.items];
  for (let page = 2; page <= first.pages; page++) rows.push(...(await read(page)).items);
  expect(rows).toHaveLength(first.total);
  return rows;
}

// ---------- the list ----------

test("every set is once on the pages, the newest first and the next ones after the closest", async () => {
  // Seventy sets of one day, some with the same name: without a last word on the order one could be on two pages, and another on none.
  await addCards(...Array.from({ length: 70 }, (_, i): Expansion => ({ game: "magic", code: `s${i}`, slug: `same-day-${i}`, name: `Same Day ${i % 7}`, released: "2019-03-03", type: "promo", cards: [beast(1)] })),
    { game: "yugioh", code: null, slug: "without-a-day", name: "Without a Day", released: null, cards: [] }, { game: "yugioh", code: "TODY", slug: "out-today", name: "Out Today", released: 0, cards: [] });
  const { rows: all } = await sql<{ id: string; game: string; day: string | null; out: boolean; renaissance: boolean }>`
    SELECT set_id::text AS id, g.code AS game, released_on AS day, (released_on <= current_date) IS TRUE AS out, slug = 'ren' AS renaissance FROM catalog.card_set JOIN catalog.game g USING (game_id)`.execute(db);
  for (const game of GAMES) {
    // "Renaissance" exists only in other languages, so nothing of it is here.
    const expected = all.filter((set) => !set.renaissance && (game === null || set.game === game));
    const parts = { released: expected.filter(({ out }) => out), coming: expected.filter(({ out }) => !out) };
    for (const part of ["released", "coming"] as const) {
      const rows = await everyRow((page) => listOf(mario, { game, part, page }));
      expect(rows.map(({ setId }) => setId).sort()).toEqual(parts[part].map(({ id }) => id).sort());
      const days = rows.map(({ releasedOn }) => releasedOn ?? "9999");
      expect(days).toEqual(part === "released" ? days.toSorted().reverse() : days.toSorted());
    }
    expect(done(await sets.counts(mario, { game })).data).toEqual({ released: parts.released.length, coming: parts.coming.length });
  }
  expect((await listOf(mario, { part: "released" })).items[0]).toMatchObject({ name: { text: "Out Today" } });
  expect((await listOf(mario, { part: "coming" })).items.at(-1)).toMatchObject({ name: { text: "Without a Day" }, code: null, releasedOn: null, progress: { have: 0, places: 0, unknown: 0 } });
  expect(await listOf(mario, { part: "coming", page: 9 })).toMatchObject({ items: [], page: 9, pages: 1 });
});

test("the words of a search are in the codes, in the names of both languages and in the series", async () => {
  const names = async (search: string, more = {}) => (await listOf(anna, { part: "released", search, ...more })).items.map(({ name }) => name.text);
  expect(await names("ldd-i")).toEqual(["Legend of Blue Eyes White Dragon"]);
  expect(await names("drago leggenda")).toEqual(["Legend of Blue Eyes White Dragon"]);
  expect(await names("mrd")).toEqual(["Mirrodin", "Metal Raiders"]);
  expect(await names("mrd", { game: "magic" })).toEqual(["Mirrodin"]);
  expect(await names("scarlet 151")).toEqual(["151"]);
  expect(await names("nothing like this")).toEqual([]);
  expect((await listOf({ ...anna, language: "it" }, { part: "released", search: "ldd-i" })).items[0]!.name).toEqual({ text: "La Leggenda del Drago Bianco Occhi Blu", lang: "it" });
});

test("the overview takes four rows, and in Magic only the sets that are news", async () => {
  const { rows, total } = await setRows(self(mario), mario, { game: "magic", part: "released", mainOnly: true }, 4);
  expect(rows).toHaveLength(4);
  const all = await setRows(self(mario), mario, { game: "magic", part: "released", mainOnly: true }, 999);
  expect(all.total).toBe(total);
  expect(all.rows.map(({ code }) => code).sort()).toEqual(["10E", "7ED", "FIN", "KHM", "MRD", "PLST"]);
});

// ---------- the places ----------

test("the places of the sets of the units", async () => {
  // Four cards with five codes. The source counts 207 cards, eight are here. One code in seven rarities. One of four numbers belongs to nobody yet.
  const places = { "legend-of-blue-eyes-white-dragon": [4, 0], "sv03.5": [207, 199], "rarity-collection-5": [1, 0], hob: [1, 0], "speed-duel-gx-duelists-of-shadows": [4, 2], "battles-of-legend-crystal-revenge": [3, 0], me09: [180, 180] };
  for (const [slug, [count, unknown]] of Object.entries(places)) expect((await factsOf(gone, await idOf(slug))).progress, slug).toMatchObject({ places: count, unknown });
});

test("the list, the progress, the page of a set, a collection and the owned cards show the same places", async () => {
  const { who: collector } = await person(90);
  const raiders = await idOf("metal-raiders"); // one of its cards has no version: it has a place, and no row, because nobody can own it
  for (const who of [mario, anna, collector]) {
    const rows = [...(await everyRow((page) => listOf(who, { part: "released", page }))), ...(await everyRow((page) => listOf(who, { part: "coming", page })))];
    const started = new Map((await everyRow(async (page) => done(await sets.progress(who, { page })).data)).map((row) => [row.setId, row]));
    const owned = await everyRow(async (page) => done(await cards.list(who, { filters: {}, page })).data);
    const ownedOnly = await everyRow((page) => listOf(who, { part: "released", ownedOnly: true, page }));
    expect(ownedOnly).toEqual(rows.filter((row) => started.has(row.setId) && row.releasedOn! <= who.today));
    expect([...started.keys()].sort()).toEqual([...new Set(owned.map(({ printing }) => printing.set.setId))].sort());
    for (const row of rows) {
      const { setId, progress } = row;
      const mine = owned.filter(({ printing }) => printing.set.setId === setId);
      const { progress: page, value } = await completionOf(who, setId);
      expect([page, (await factsOf(who, setId)).progress], row.name.text).toEqual([progress, progress]);
      const { counts, items } = await checklistOf(who, setId);
      const known = progress.places - progress.unknown - (setId === raiders ? 1 : 0);
      expect(counts, row.name.text).toMatchObject({ all: known, owned: progress.have, missing: known - progress.have });
      const filled = mine.filter(({ printing }) => !ONLY_WITHDRAWN.includes(printing.name.text)).map(({ printing }) => (printing.game === "yugioh" ? printing.cardId : printing.number));
      expect(progress.have, row.name.text).toBe(new Set(filled).size);
      expect(items.filter(({ copies }) => copies > 0)).toHaveLength(Math.min(progress.have, items.length));
      expect(started.get(setId)?.progress ?? { ...progress, have: 0 }).toEqual(progress);
      if (started.has(setId)) expect(started.get(setId)!.value).toEqual(value);
      expect(value.priced + value.unpriced).toBe(mine.reduce((sum, { copies }) => sum + copies, 0));
    }
    const { unpriced } = done(await sets.progress(who, {})).data;
    expect(unpriced).toBe(owned.filter(({ price }) => price === null).reduce((sum, { copies }) => sum + copies, 0));
  }
});

test("a collection that has all the owned cards of a set misses the same ones", async () => {
  const who = await newPerson();
  const holdings = [];
  for (const [code, words] of [["HAND-EN002", "first"], ["HAND-E003", "first"]] as const) holdings.push(await own(who, (await version(code, words, code === "HAND-EN002" ? { rarity: "Secret Rare" } : undefined)).variantId));
  const collectionId = await make(who, "Hand", { kind: "set", setId: hand });
  await put(who, collectionId, ...holdings);
  const { goal } = done(await collections.one(who, { collectionId })).data;
  expect(goal!.progress).toEqual((await completionOf(who, hand)).progress);
  const places = done(await collections.copies(who, { collectionId })).data.items.filter((row) => row.kind === "missing").map(({ printing }) => printing.name.text);
  expect((await checklistOf(who, hand, { show: "missing" })).items.map(({ printing }) => printing.name.text)).toEqual(places);
});

test("the most complete sets first, then the newest, and the overview leaves out the ones without a filled place", async () => {
  const who = await newPerson();
  const cardsOf = (count: number) => Array.from({ length: count }, (_, i) => beast(i + 1));
  const set = (slug: string, released: string, count: number): Expansion => ({ game: "pokemon", code: slug, slug, name: slug, released, cards: cardsOf(count) });
  await addCards(set("PRA", "2001-01-01", 2), set("PRB", "2002-01-01", 4), set("PRC", "2003-01-01", 4), { ...set("PRD", "2004-01-01", 3), cards: [beast(1), { ...beast(2), retired: true }] });
  for (const code of ["PRA 1", "PRB 1", "PRB 2", "PRC 1", "PRC 2", "PRC 3", "PRD 2"]) await own(who, (await version(code)).variantId, 2);
  const { items, unpriced } = done(await sets.progress(who, { game: "pokemon" })).data;
  expect(items.map(({ code, progress: { have, places }, value }) => [code, have, places, value.value])).toEqual([["PRC", 3, 4, "12.00"], ["PRB", 2, 4, "6.00"], ["PRA", 1, 2, "2.00"], ["PRD", 0, 1, "4.00"]]);
  expect(unpriced).toBe(0);
  const nearest = await nearestToComplete(self(who), who, "pokemon", 2);
  expect([nearest.items.map(({ code }) => code), nearest.sets]).toEqual([["PRC", "PRB"], 3]);
  expect((await nearestToComplete(self(who), who, "magic", 8))).toEqual({ items: [], sets: 0 });
});

// ---------- the page of a set ----------

test("the facts of a set", async () => {
  const old = (code: string, name: string) => ({ number: code, name, rarity: "Common", versions: { unlimited: 1 } });
  await addCards({ game: "yugioh", code: "OLDS", slug: "old-set", name: "Old Set", released: "2002-02-02", cards: [
    old("OLDS-001", "First"), old("OLDS-E001", "First"), old("OLDS-EN001", "First"), old("OLDS-002", "Second"), old("OLDS-EN002", "Second")] });
  expect((await factsOf(mario, await idOf("old-set"))).codes).toEqual({ count: 5, prefixes: ["OLDS-", "OLDS-E", "OLDS-EN"] });
  // A deck with a token has two ways to begin, a recent box has two cards with one code more, and each of them alone is not an old set.
  for (const slug of ["structure-deck-machine-reactor", "chimera-duelists", "rarity-collection-5"]) expect((await factsOf(mario, await idOf(slug))).codes, slug).toBeNull();

  const mew = await idOf("sv03.5");
  expect(await factsOf({ ...mario, language: "it" }, mew)).toMatchObject({
    name: { text: "151", lang: "it" }, otherName: null, code: "MEW", type: null, series: "Scarlet & Violet", printedTotal: 165, codes: null, reminder: false, collections: [{ name: "Blue 151", hue: 30 }] });
  expect(await factsOf(mario, await idOf("base1"))).toMatchObject({ otherName: { text: "Set Base", lang: "it" }, printedTotal: null }); // 102 on the cards, and only six are here
  expect(await factsOf({ ...mario, language: "it" }, await idOf("base1"))).toMatchObject({ name: { text: "Set Base", lang: "it" }, otherName: { text: "Base Set", lang: "en" } });
  expect(await factsOf({ ...mario, language: "it" }, await idOf("hob"))).toMatchObject({ name: { text: "The Hobbit", lang: "en" }, otherName: null, type: "expansion", reminder: true, collections: [] });
});

test("the collections of a set are in the order they were made, and only of who asks", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  const takes = { kind: "set", setId: hand } as const;
  const ids = [await make(who, "Second name", takes), await make(who, "First name", takes)];
  await make(other, "Of somebody else", takes);
  expect((await factsOf(who, hand)).collections.map(({ collectionId }) => collectionId)).toEqual(ids);
});

test("without copies: what is missing, and what it costs", async () => {
  const who = await newPerson();
  const none = { value: "0.00", priced: 0, unpriced: 0 };
  expect(await completionOf(who, hand)).toEqual({ progress: { have: 0, places: 8, unknown: 3 }, value: none, cost: { value: "12.00", priced: 4, unpriced: 1 }, severalRarities: true });
  expect(await completionOf(who, hand, "version")).toEqual({ progress: { have: 0, places: 10, unknown: 3 }, value: none, cost: { value: "32.00", priced: 5, unpriced: 2 }, severalRarities: false });
  const rows = (await checklistOf(who, hand)).items;
  expect(rows.map(({ printing, version: shown, lowest, copies, value }) => [printing.number, printing.rarity!.name, shown.edition, lowest, copies, value])).toEqual([
    ["HAND-EN001", "Common", "first", "1.00", 0, null], ["HAND-EN002", "Common", "first", "2.00", 0, null], ["HAND-EN003", "Common", "first", "3.00", 0, null],
    ["HAND-EN005", "Common", "first", null, 0, null], ["HAND-EN006", "Common", "first", "6.00", 0, null]]);
  expect(rows.map(({ rarityTells }) => rarityTells)).toEqual([false, true, false, false, false]);
  const { cards: names } = done(await sets.missing(who, { setId: hand })).data;
  expect(names.map(({ number, name, rarity, lowest }) => [number, name.text, rarity, lowest])).toEqual(rows.map(({ printing, lowest }) => [printing.number, printing.name.text, "Common", lowest]));
  // Every version, the usual one of each card first.
  expect((await checklistOf(who, hand, { countBy: "version" })).items.map(({ printing, version: { edition }, lowest }) => [printing.number.slice(-3), printing.rarity!.name, edition, lowest])).toEqual([
    ["001", "Common", "first", "1.00"], ["001", "Common", "unlimited", null], ["002", "Common", "first", "2.00"], ["002", "Secret Rare", "first", "20.00"],
    ["003", "Common", "first", "3.00"], ["005", "Common", "first", null], ["006", "Common", "first", "6.00"]]);
});

test("with a rarity that is not the cheapest, a withdrawn code and a card that is only withdrawn", async () => {
  const who = await newPerson();
  await own(who, (await version("HAND-EN002", "first", { rarity: "Secret Rare" })).variantId);
  await own(who, (await version("HAND-E003")).variantId, 2);
  await own(who, (await version("HAND-EN004")).variantId);
  const value = { value: "29.00", priced: 4, unpriced: 0 }; // 20, twice 2.50 and 4
  expect(await completionOf(who, hand)).toEqual({ progress: { have: 2, places: 8, unknown: 3 }, value, cost: { value: "7.00", priced: 2, unpriced: 1 }, severalRarities: true });
  expect(await completionOf(who, hand, "version")).toEqual({ progress: { have: 1, places: 10, unknown: 3 }, value, cost: { value: "12.00", priced: 4, unpriced: 2 }, severalRarities: false });

  const short = (rows: Awaited<ReturnType<typeof checklistOf>>["items"]) =>
    rows.map(({ printing, copies, value, lowest, otherVersion }) => [printing.number.slice(5), printing.rarity!.name, copies, value, lowest, otherVersion]);
  const all = await checklistOf(who, hand);
  expect(short(all.items)).toEqual([
    ["EN001", "Common", 0, null, "1.00", false], ["EN002", "Secret Rare", 1, "20.00", "2.00", false], ["E003", "Common", 2, "5.00", "3.00", false],
    ["EN005", "Common", 0, null, null, false], ["EN006", "Common", 0, null, "6.00", false]]);
  expect(all.counts).toEqual({ all: 5, owned: 2, missing: 3, toWish: 3 });
  const versions = await checklistOf(who, hand, { countBy: "version", show: "missing" });
  expect(short(versions.items)).toEqual([
    ["EN001", "Common", 0, null, "1.00", false], ["EN001", "Common", 0, null, null, false], ["EN002", "Common", 0, null, "2.00", true],
    ["EN003", "Common", 0, null, "3.00", true], ["EN005", "Common", 0, null, null, false], ["EN006", "Common", 0, null, "6.00", false]]);
  expect([versions.total, versions.counts]).toEqual([6, { all: 7, owned: 1, missing: 6, toWish: 6 }]);
  expect(short((await checklistOf(who, hand, { show: "owned" })).items)).toEqual(short(all.items).slice(1, 3));
  // In dollars, with the rate of today: 1.10.
  expect(await completionOf({ ...who, currency: "USD" }, hand)).toMatchObject({ value: { value: "31.90" }, cost: { value: "7.70" } });
});

test("a set without prices has no cost, and says how many cards have none", async () => {
  expect((await completionOf(gone, await idOf("duelists-of-tomorrow"))).cost).toEqual({ value: "0.00", priced: 0, unpriced: 1 });
  expect(await completionOf(gone, await idOf("me09"))).toEqual({
    progress: { have: 0, places: 180, unknown: 180 }, value: { value: "0.00", priced: 0, unpriced: 0 }, cost: { value: "0.00", priced: 0, unpriced: 0 }, severalRarities: false });
});

test("the pages of the checklist follow the numbers, and a number of Pokémon has its total", async () => {
  await addCards({ game: "pokemon", code: "HUN", slug: "hundred", name: "A Hundred", released: "2020-01-01", official: 150, cards: Array.from({ length: 100 }, (_, i) => beast(100 - i)) });
  const [who, setId] = [await newPerson(), await idOf("hundred")];
  await own(who, (await version("HUN 70")).variantId);
  const numbers = (await everyRow((page) => checklistOf(who, setId, { page }))).map(({ printing }) => printing.number);
  expect(numbers).toEqual(Array.from({ length: 100 }, (_, i) => `${i + 1}/150`));
  expect(await checklistOf(who, setId, { show: "missing", page: 2 })).toMatchObject({ page: 2, pages: 2, total: 99 });
  expect(await checklistOf(who, setId, { page: 7 })).toMatchObject({ items: [], page: 7, pages: 2, total: 100 });
  const { cards: rest } = done(await sets.missing(who, { setId })).data;
  expect(rest.map(({ number }) => number)).toEqual(numbers.filter((number) => number !== "70/150"));
});

test("a set that does not exist, or that is only digital, is not found", async () => {
  const digital = await idOf("ren");
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET is_digital = true WHERE set_id = $1", [digital]));
  for (const setId of ["999999999", digital]) {
    for (const read of [sets.one, sets.completion, sets.checklist, sets.missing]) expect(await read(mario, { setId })).toEqual(refused("notFound"));
    expect(await sets.wishMissing(mario, call({ setId }))).toEqual(refused("notFound"));
    for (const on of [true, false]) expect(await sets.remind(mario, call({ setId, on }))).toEqual(refused("notFound"));
  }
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET is_digital = false WHERE set_id = $1", [digital]));
});

// ---------- the wishes for the missing cards ----------

const hearts = async (who: Viewer, countBy: CountBy) => (await checklistOf(who, hand, { countBy })).items.map(({ wishIds }) => wishIds.length);

test.each(WAYS)("the missing cards go on the wishlist once, in their order, and come back: by %s", async (countBy) => {
  const who = await newPerson();
  await own(who, (await version("HAND-EN001", "first")).variantId);
  // One wish for a version, and one for any version of another card.
  const [secret, zeta] = [await version("HAND-EN002", "first", { rarity: "Secret Rare" }), await version("HAND-EN006")];
  await wish(who, { printingId: secret.printingId, variantId: secret.variantId });
  await wish(who, { printingId: zeta.printingId });
  expect(await hearts(who, countBy)).toEqual(countBy === "place" ? [0, 1, 0, 0, 1] : [0, 0, 0, 1, 0, 0, 1]);

  const before = await tablesOf(who);
  const { counts } = await checklistOf(who, hand, { countBy });
  const { data, changeId } = done(await sets.wishMissing(who, call({ setId: hand, countBy })));
  expect(data).toEqual({ added: counts.toWish });
  // By place the wish is for any version, and Beta has one already, for another rarity. By version it is for exactly that one.
  const added = (await wishlist(who)).items.slice(0, data.added);
  const expected = countBy === "place" ? [["003", null], ["005", null]] : [["001", "unlimited"], ["002", "first"], ["003", "first"], ["005", "first"]];
  expect(added.map(({ printing, variantId, shown }) => [printing.number.slice(-3), variantId && (variantId === shown.variantId)])).toEqual(expected.map(([number, edition]) => [number, edition && true]));
  expect(added.map(({ collection }) => collection)).toEqual(added.map(() => null));
  expect((await checklistOf(who, hand, { countBy })).counts.toWish).toBe(0);
  expect(await sets.wishMissing(who, call({ setId: hand, countBy }))).toEqual({ ok: true, data: { added: 0 }, changeId: null });

  expect(await takeBack(who, changeId)).toMatchObject({ ok: true, data: { notes: [] } });
  expectBack(await tablesOf(who), before);
});

test("a place with more rarities is wished in the cheapest one", async () => {
  const who = await newPerson();
  done(await sets.wishMissing(who, call({ setId: hand })));
  const beta = (await wishlist(who)).items.find(({ printing }) => printing.number === "HAND-EN002")!;
  expect([beta.printing.rarity!.name, beta.variantId]).toEqual(["Common", null]);
});

test("the wishes are for the only collection that completes the set, and for none when they are two", async () => {
  const who = await newPerson();
  const collectionId = await make(who, "Hand", { kind: "set", setId: hand });
  const { changeId } = done(await sets.wishMissing(who, call({ setId: hand })));
  expect(new Set((await wishlist(who)).items.map(({ collection }) => collection?.collectionId))).toEqual(new Set([collectionId]));
  done(await takeBack(who, changeId));
  await make(who, "Hand again", { kind: "set", setId: hand });
  done(await sets.wishMissing(who, call({ setId: hand })));
  expect(new Set((await wishlist(who)).items.map(({ collection }) => collection))).toEqual(new Set([null]));
});

test("the undo takes away the wishes that are still there, and is refused when none is", async () => {
  const who = await newPerson();
  const { changeId } = done(await sets.wishMissing(who, call({ setId: hand })));
  const ids = (await wishlist(who)).items.map(({ wishId }) => wishId);
  done(await wishes.remove(who, call({ wishIds: ids.slice(1) })));
  const last = done(await wishes.remove(who, call({ wishIds: ids.slice(0, 1) })));
  expect(await takeBack(who, changeId)).toEqual(missing);
  done(await takeBack(who, last.changeId));
  done(await takeBack(who, changeId));
  expect((await wishlist(who)).total).toBe(0);
});

test("a complete set has nothing to wish, and its wishes do not count for somebody else", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  await own(who, (await version("hob 247", "normal")).variantId);
  const setId = await idOf("hob");
  expect(await sets.wishMissing(who, call({ setId }))).toEqual({ ok: true, data: { added: 0 }, changeId: null });
  expect((await checklistOf(who, setId)).counts).toEqual({ all: 1, owned: 1, missing: 0, toWish: 0 });
  done(await sets.wishMissing(other, call({ setId })));
  expect((await checklistOf(other, setId)).items[0]!.wishIds).toHaveLength(1);
  expect((await checklistOf(who, setId)).items[0]!.wishIds).toEqual([]);
});

// ---------- the reminder ----------

const reminded = async (who: Viewer, setId: string) => (await factsOf(who, setId)).reminder;
const remind = async (who: Viewer, setId: string, on: boolean) => done(await sets.remind(who, call({ setId, on }))).changeId;

test("a reminder is asked once, and each change goes back in any order", async () => {
  const setId = await idOf("hob");
  const who = await newPerson();
  const before = await tablesOf(who);
  const first = await remind(who, setId, true);
  expect(await remind(who, setId, true)).toBeNull(); // nothing changed, so there is nothing to take back
  expect([await reminded(who, setId), (await listOf(who, { part: "coming", search: "hobbit" })).items[0]!.reminder]).toEqual([true, true]);
  done(await takeBack(who, first));
  expect(await reminded(who, setId)).toBe(false);
  expectBack(await tablesOf(who), before);

  for (const order of [[0, 1], [1, 0]]) {
    const changes = [await remind(who, setId, true), await remind(who, setId, false)];
    for (const i of order) done(await takeBack(who, changes[i]!));
    expect(await reminded(who, setId), order.join()).toBe(false);
  }
  // What was done after stays: on, off and on again, and the first two go back.
  const [on, off] = [await remind(who, setId, true), await remind(who, setId, false), await remind(who, setId, true)];
  done(await takeBack(who, off));
  done(await takeBack(who, on));
  expect(await reminded(who, setId)).toBe(true);
});

test("a set that is out has no day to wait for, but its old reminder can go away and come back", async () => {
  await addCards({ game: "magic", code: "soon", slug: "soon", name: "Soon", released: 3, type: "promo", cards: [] });
  const [who, setId] = [await newPerson(), await idOf("soon")];
  await remind(who, setId, true);
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET released_on = current_date WHERE set_id = $1", [setId]));
  expect(await sets.remind(who, call({ setId, on: true }))).toEqual(refused("alreadyReleased"));
  const off = await remind(who, setId, false);
  done(await takeBack(who, off));
  expect(await reminded(who, setId)).toBe(true);
  // Without a day it is still to come.
  expect(await remind(who, await idOf("without-a-day"), true)).not.toBeNull();
});

test("the undo is refused when the set does not exist any more", async () => {
  await addCards({ game: "magic", code: "joined", slug: "joined", name: "Joined", released: 30, cards: [] });
  const [who, setId] = [await newPerson(), await idOf("joined")];
  await remind(who, setId, true);
  const off = await remind(who, setId, false);
  await asOwner((owner) => owner.query("DELETE FROM catalog.card_set WHERE set_id = $1", [setId]));
  expect(await takeBack(who, off)).toEqual(missing);
});
