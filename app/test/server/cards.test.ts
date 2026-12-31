import { beforeAll, describe, expect, test, vi } from "vitest";
import * as contracts from "@/contracts/cards.ts";
import { Direction, Filters, readAddress, Sort } from "@/contracts/cards.ts";
import { ownedCards, ownedCardsById } from "@/server/cards/owned-cards.ts";
import * as cards from "@/server/cards/cards.ts";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { self } from "@/server/subject.ts";
import { collection, manyKinds, place, putFree } from "./cards.help.ts";
import { randomFilters } from "./cards.random.ts";
import { asOwner, version } from "./cards.ts";
import { anna, call, done, forget, mario, newPerson, own, refused } from "./help.ts";
import { completePerson, expectBack, tablesOf } from "./tables.ts";

type Chosen = Parameters<typeof cards.list>[1]["filters"];
type Asked = Omit<Parameters<typeof cards.list>[1], "filters">;
const listed = async (who: Viewer, filters: Chosen = {}, asked: Asked = {}) => done(await cards.list(who, { filters, ...asked })).data;
const idsIn = async (who: Viewer, filters: Chosen = {}, asked: Asked = {}) => (await listed(who, filters, asked)).items.map(({ holdingId }) => holdingId);
const savedOf = async (who: Viewer) => done(await cards.savedFilters(who, {})).data;
const save = async (who: Viewer, name: string, filters: Chosen) => done(await cards.saveFilter(who, call({ name, filters }))).data.savedFilterId;
const takeBack = (who: Viewer, changeId: string | null) => undo(who, call({ changeId: changeId! }));
const undoRefused = (reason: string) => refused("undoRefused", { reason, copies: null, collections: [] });
const idOf = async ({ userId }: Viewer, table: "collection" | "place" | "saved_filter", name: string) =>
  (await sql<{ id: string }>`SELECT ${sql.ref(`${table}_id`)}::text AS id FROM ${sql.table(`portfolio.${table}`)} WHERE user_id = ${userId} AND name = ${name}`.execute(db)).rows[0]!.id;

beforeAll(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

test.each([1, 2, 3, 4])("random filters show what a simple model says, and each number is the one of the list after it: %i", async (seed) => {
  expect(await randomFilters(seed, 25)).toEqual([]);
});

// ---------- the filters ----------

test("an old address opens the list, and only what the person can have deleted is counted", async () => {
  const [mine, notMine] = [await idOf(mario, "collection", "Blue favourites"), await idOf(anna, "collection", "Red favourites")];
  const annas = await idOf(anna, "place", "Red box");
  const { setId } = await version("LOB-005", "first");
  const { rows: [unknown] } = await sql<{ id: string }>`SELECT rarity_id::text AS id FROM catalog.rarity WHERE code = 'unknown' LIMIT 1`.execute(db);
  const { filters } = readAddress({
    set: [setId, "999999", "x", ...Array.from({ length: 150 }, (_, i) => String(900000 + i))].join(","),
    collection: [mine, notMine, "888888", "none"].join(","), place: `${annas},-4`, lang: "it,klingon",
    rarity: `${unknown!.id},777777`, condition: "NM,BAD", finish: "normal-first,normal", sort: "wrong", page: "zero", q: "mago",
  });
  expect(filters.sets).toHaveLength(contracts.MAX_VALUES);
  const answer = await listed(mario, filters);
  expect(answer.filters).toEqual(Filters.parse({ query: "mago", sets: [setId], collections: [mine, "none"], languages: ["it"], conditions: ["NM"], finishes: ["normal-first"] }));
  expect(answer.gone).toEqual({ collections: 2, places: 1 });
  expect(answer.names).toMatchObject({ sets: [{ setId }], collections: [{ collectionId: mine, name: "Blue favourites" }], places: [], rarities: [] });
  expect(answer.summary).toMatchObject({ cards: 1, copies: 1, owned: 3 });
});

test("when everything in the address is gone, the list and the binder open whole", async () => {
  const filters = { collections: ["888888"], places: ["999999"] };
  const [whole, answer] = [await listed(mario), await listed(mario, filters)];
  expect(answer).toEqual({ ...whole, gone: { collections: 1, places: 1 } });
  expect(done(await cards.binder(mario, { filters })).data).toMatchObject({ filters: Filters.parse({}), gone: { collections: 1, places: 1 }, summary: whole.summary });
});

describe("a card with copies in two collections and some free", async () => {
  const who = await newPerson();
  const [box, binder, shelf] = [await place(who, "Box"), await place(who, "Binder"), await place(who, "Shelf")];
  const card = await own(who, (await version("LOB-005", "first")).variantId, 7);
  await putFree(card, shelf); // 2 in the first, 1 in the second, 4 free on the shelf
  const [first, second] = [await collection(who, "First", [[card, 2]], box), await collection(who, "Second", [[card, 1]], binder)];
  const spare = await own(who, (await version("MEW 006")).variantId, 3); // in no collection, without a place

  test.each<[string, Chosen, copies: Record<string, number>]>([
    ["nothing", {}, { [card]: 7, [spare]: 3 }],
    ["a collection", { collections: [first] }, { [card]: 2 }],
    ["both collections", { collections: [first, second] }, { [card]: 3 }],
    ["no collection: its spare copies do not count", { collections: ["none"] }, { [spare]: 3 }],
    ["a collection, or none", { collections: [second, "none"] }, { [card]: 1, [spare]: 3 }],
    ["a place", { places: [box] }, { [card]: 2 }],
    ["two places", { places: [box, shelf] }, { [card]: 6 }],
    ["no place", { places: ["none"] }, { [spare]: 3 }],
    ["free copies: every copy counts", { free: true }, { [card]: 7, [spare]: 3 }],
    ["a collection and its place", { collections: [first], places: [box] }, { [card]: 2 }],
    ["a collection and the place of another one", { collections: [first], places: [binder] }, {}],
    ["no collection and a place", { collections: ["none"], places: [shelf] }, {}],
    ["a collection with free copies", { collections: [second], free: true }, { [card]: 1 }],
    ["free copies in the place that has them", { free: true, places: [shelf] }, { [card]: 4 }],
    ["free copies in a place with only a collection", { free: true, places: [box] }, {}],
    ["free copies in one of two places", { free: true, places: [box, shelf] }, { [card]: 6 }],
    ["free copies, a collection and its place", { free: true, collections: [first], places: [box] }, {}],
    ["free copies, a collection and all the places", { free: true, collections: [first], places: [box, shelf] }, { [card]: 2 }],
  ])("%s", async (_, filters, copies) => {
    const { items, summary } = await listed(who, filters);
    expect(items.map(({ holdingId }) => holdingId).sort()).toEqual(Object.keys(copies).sort());
    const all: Record<string, number> = { [card]: 7, [spare]: 3 };
    expect([summary.copies, summary.owned]).toEqual([Object.values(copies).reduce((a, b) => a + b, 0), Object.keys(copies).reduce((sum, id) => sum + all[id]!, 0)]);
    expect(items.every((item) => item.copies === all[item.holdingId])).toBe(true);
  });
});

test("the words are looked for in the names of the expansion only where the page has no filter for it", async () => {
  const asked = { filters: Filters.parse({ query: "mago legend" }), game: null, sort: "value", direction: null, page: 1 } as const;
  const [here, there] = [await ownedCards(self(mario), mario, asked), await ownedCards(self(mario), mario, { ...asked, withSetNames: true })];
  expect([here.total, there.total > 0]).toEqual([0, true]);
  expect(await listed(mario, { query: "mago legend" }, { sort: "value" })).toMatchObject({ total: 0 });
});

// ---------- the order and the pages ----------

test("every row is on one page only, in the six orders and the two directions", async () => {
  const who = await newPerson();
  const holdings = await manyKinds(who, 150);
  await sql`UPDATE portfolio.movement SET created_at = now() - movement_id % 7 * interval '1 day' WHERE holding_id = ANY (${holdings}::bigint[])`.execute(db);
  for (const sort of Sort.options) {
    for (const direction of Direction.options) {
      const pages = await Promise.all([1, 2, 3].map((page) => listed(who, {}, { sort, direction, page })));
      const rows = pages.flatMap(({ items }) => items);
      expect(rows.map(({ holdingId }) => holdingId).sort()).toEqual([...holdings].sort());
      if (sort !== "value" && sort !== "price") continue;
      const amounts = rows.map((row) => row[sort]);
      const known = amounts.filter((amount) => amount !== null).map(Number);
      expect(known.length).toBeGreaterThan(0);
      expect(amounts.slice(known.length).every((amount) => amount === null)).toBe(true);
      expect(known).toEqual(known.toSorted((a, b) => (direction === "asc" ? a - b : b - a)));
    }
  }
  const last = await listed(who, {}, { page: 9 });
  expect(last).toMatchObject({ items: [], page: 9, pages: 3, total: 150, summary: { copies: 300 }, empty: null });
  await forget(who);
});

test("the cards that were there keep their place after an import has joined two records", async () => {
  const who = await newPerson();
  const held: string[] = [];
  for (const [i, code] of ["LOB-005", "MEW 006", "fin 115"].entries()) {
    const id = await own(who, (await version(code)).variantId);
    await sql`UPDATE portfolio.movement SET created_at = now() - ${3 - i} * interval '1 day' WHERE holding_id = ${id}`.execute(db);
    held.push(id);
  }
  const before = await idsIn(who);
  expect(before).toEqual(held.toReversed());
  // Its movements written again, with new numbers and the old moments.
  await sql`WITH gone AS (DELETE FROM portfolio.movement WHERE holding_id = ${held[0]!} RETURNING *)
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, created_at) SELECT holding_id, delta, kind, occurred_on, created_at FROM gone`.execute(db);
  expect(await idsIn(who)).toEqual(before);
  await forget(who);
});

test("a card without its line in the search stays in the list and in the totals, and is the last one by name", async () => {
  const who = await newPerson();
  const { variantId, printingId } = await version("BS 4", "holo unlimited");
  const [without, other] = [await own(who, variantId), await own(who, (await version("MEW 006")).variantId)];
  await asOwner((owner) => owner.query("DELETE FROM catalog.printing_search WHERE printing_id = $1", [printingId]));
  for (const direction of Direction.options) expect(await idsIn(who, {}, { sort: "name", direction })).toEqual([other, without]);
  expect((await listed(who)).summary).toMatchObject({ cards: 2, copies: 2 });
  expect(await idsIn(who, { query: "charizard" })).toEqual([other]);
});

test("the same rows for cards already chosen, in the order received", async () => {
  const { items } = await listed(mario, {}, { sort: "price" });
  const asked = items.toReversed();
  const { rows: [annas] } = await sql<{ id: string }>`SELECT holding_id::text AS id FROM portfolio.holding WHERE user_id = 2 AND quantity > 0 LIMIT 1`.execute(db);
  const { rows: [empty] } = await sql<{ id: string }>`SELECT holding_id::text AS id FROM portfolio.holding WHERE user_id = 1 AND quantity = 0 LIMIT 1`.execute(db);
  expect(await ownedCardsById(self(mario), mario, [annas!.id, ...asked.map(({ holdingId }) => holdingId), empty!.id, "999999"])).toEqual(asked);
  expect(await ownedCardsById(self(mario), mario, [])).toEqual([]);
});

test("amounts are in the currency of who looks, and the ones without a price are told", async () => {
  const [euro, dollars] = [await listed(mario, {}, { sort: "price" }), await listed({ ...mario, currency: "USD" }, {}, { sort: "price" })];
  const { rows: [last] } = await sql<{ rate: number }>`SELECT rate::float8 AS rate FROM market.exchange_rate ORDER BY rate_on DESC LIMIT 1`.execute(db);
  const rate = last!.rate;
  expect(dollars.items.map(({ holdingId }) => holdingId)).toEqual(euro.items.map(({ holdingId }) => holdingId));
  expect(Number(dollars.items[0]!.price)).toBeCloseTo(Number(euro.items[0]!.price) * rate, 1);
  expect(Number(dollars.summary.value.value)).toBeCloseTo(Number(euro.summary.value.value) * rate, 0);
  expect(euro.items.at(-1)).toMatchObject({ price: null, value: null });
  expect(euro.summary.value.unpriced).toBeGreaterThan(0);
  expect(euro.summary.value.priced + euro.summary.value.unpriced).toBe(euro.summary.copies);
});

test("nobody sees or counts what another person has", async () => {
  const all = await idsIn(mario);
  const { rows } = await sql<{ id: string; user: string }>`SELECT holding_id::text AS id, user_id::text AS user FROM portfolio.holding WHERE quantity > 0`.execute(db);
  expect([...all].sort()).toEqual(rows.filter(({ user }) => user === "1").map(({ id }) => id).sort());
  const { collections, places } = done(await cards.options(mario, { filters: {}, groups: ["collections", "places"] })).data;
  for (const { name } of [...collections!.items, ...places!.items]) expect(name).toMatch(/^Blue /);
  const others = rows.filter(({ user }) => user === "2").map(({ id }) => id);
  expect(done(await cards.selection(mario, { holdingIds: others, filters: {} })).data).toEqual({ rows: 0, copies: 0, free: 0, hidden: 0, places: [] });
  expect((await savedOf(mario)).savedFilters.map(({ name }) => name)).toEqual(["Blue Italian"]);
});

// ---------- an empty list ----------

test("an empty list says why", async () => {
  const who = await newPerson();
  expect(await listed(who, { query: "mago" })).toMatchObject({ items: [], pages: 1, total: 0, empty: { why: "noCards" } });
  await own(who, (await version("LOB-005", "first")).variantId, 2);
  expect((await listed(who, {}, { game: "magic" })).empty).toEqual({ why: "noCardsInGame" });
  expect((await listed(who, { query: "mago", languages: ["en"] })).empty).toEqual({ why: "filters", without: [{ filter: "languages", cards: 1 }], everywhere: 0 });
  await own(who, (await version("MEW 006")).variantId);
  expect((await listed(who, { query: "mago" }, { game: "pokemon" })).empty).toEqual({ why: "filters", without: [{ filter: "query", cards: 1 }], everywhere: 1 });
  const binder = done(await cards.binder(who, { filters: { query: "mago" }, game: "pokemon" })).data;
  expect(binder).toMatchObject({ sheets: [], pages: 1, pockets: 0, empty: { why: "filters", everywhere: 1 } });
  await forget(who);
});

// ---------- the binder and the choices ----------

test("a pocket has all the copies of a version, shows the kind with most of them, and says what it differs by", async () => {
  const who = await newPerson();
  const [normal, reverse] = [await version("EX 6", "holo"), await version("EX 6", "reverse")].map(({ variantId }) => variantId);
  await own(who, normal!, 1, { condition: "MT" });
  await own(who, normal!, 3, { lang: "en", condition: "EX" });
  await own(who, reverse!, 1, { lang: "ja" });
  const { sheets, pockets, summary } = done(await cards.binder(who, { filters: {}, sort: "quantity" })).data;
  expect([pockets, summary.copies]).toEqual([2, 5]);
  expect(sheets[0]!.pockets).toMatchObject([
    { version: { variantId: normal }, lang: "en", copies: 4, tells: expect.arrayContaining(["version"]) },
    { version: { variantId: reverse }, lang: "ja", copies: 1, tells: expect.arrayContaining(["version"]) },
  ]);
  expect(done(await cards.binder(who, { filters: { languages: ["it"] } })).data.sheets[0]!.pockets).toMatchObject([{ lang: "it", copies: 1 }]);
  await forget(who);
});

test("a choice with zero stays, and what the chosen game cannot have is not offered", async () => {
  const groups = [...contracts.FilterGroup.options];
  const { data: all } = done(await cards.options(mario, { filters: { query: "nobody has this" }, groups }));
  expect(all.languages!.length).toBeGreaterThan(1);
  expect(all.sets!.every(({ cards }) => cards === 0) && all.collections!.items.length === 4 && all.places!.items.length === 3).toBe(true);
  expect(all.rarities!.some(({ name }) => /unknown/i.test(name))).toBe(false);
  const { data: magic } = done(await cards.options(mario, { filters: {}, game: "magic", groups }));
  expect(new Set([...magic.sets!, ...magic.rarities!].map(({ game }) => game))).toEqual(new Set(["magic"]));
  expect(magic.collections!.items.map(({ name }) => name)).not.toContain("Blue 151");
  expect(magic.collections!.items.map(({ name }) => name)).toEqual(expect.arrayContaining(["Blue favourites", "Blue lands"]));
  const { data: one } = done(await cards.options(mario, { filters: {}, groups: ["places"] }));
  expect(Object.entries(one).flatMap(([group, choices]) => (choices === null ? [] : [group]))).toEqual(["places"]);
});

// ---------- the selection ----------

test("select all takes the first 500 rows of the list, and the bar counts what is still there", async () => {
  const who = await newPerson();
  const holdings = await manyKinds(who, 520);
  const view = { sort: "name", direction: "desc" } as const;
  const { holdingIds, total } = done(await cards.ids(who, { filters: {}, ...view })).data;
  expect([holdingIds.length, total]).toEqual([500, 520]);
  expect(holdingIds.slice(0, 60)).toEqual(await idsIn(who, {}, view));
  const box = await place(who, "Box");
  const [boxed, used, sold] = holdings as [string, string, string];
  await putFree(boxed, box);
  await collection(who, "Trial", [[used, 2]]);
  await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (${sold}, -2, 'sale')`.execute(db);
  const chosen = holdings.slice(0, 5);
  const { data } = done(await cards.selection(who, { holdingIds: [...chosen, "999999"], filters: { places: [box] } }));
  expect(data).toEqual({ rows: 4, copies: 8, free: 6, hidden: 3, places: [{ placeId: box, free: 2 }, { placeId: null, free: 4 }] });
  await forget(who);
});

// ---------- the saved filters ----------

test("saved filters are in the order they were made, without what is gone, with the number of the chosen game", async () => {
  const who = await completePerson();
  const [box, lands] = [await idOf(who, "place", "Blue box"), await idOf(who, "collection", "Blue lands")];
  await save(who, "Lands", { collections: [lands], places: [box] });
  await sql`DELETE FROM portfolio.collection WHERE collection_id = ${lands}`.execute(db);
  const { savedFilters, names } = await savedOf(who);
  expect(savedFilters).toMatchObject([
    { name: "Blue Italian", filters: { places: [box], languages: ["it"] }, gone: { collections: 0, places: 0 } },
    { name: "Lands", filters: { places: [box], collections: [] }, gone: { collections: 1, places: 0 } },
  ]);
  expect(names.places).toMatchObject([{ placeId: box, name: "Blue box" }]);
  for (const game of ["magic", "yugioh"] as const) {
    const { data } = done(await cards.savedFilters(who, { game }));
    for (const { filters, cards } of data.savedFilters) expect(cards).toBe((await listed(who, filters, { game })).summary.cards);
  }
});

test("the second press saves nothing more, and another filter cannot have the same name", async () => {
  const who = await newPerson();
  const dragons = { query: "dragon" };
  const id = await save(who, "Dragons", dragons);
  expect(await save(who, "Dragons", dragons)).toBe(id);
  expect(await cards.saveFilter(who, call({ name: "DRAGONS", filters: dragons }))).toEqual(refused("nameTaken"));
  expect(await cards.saveFilter(who, call({ name: "Dragons", filters: { query: "mago" } }))).toEqual(refused("nameTaken"));
  const windows = await Promise.all(["mew", "char"].map((query) => cards.saveFilter(who, call({ name: "Both", filters: { query } }))));
  expect(windows.filter(({ ok }) => ok)).toHaveLength(1);
  expect(windows.find(({ ok }) => !ok)).toEqual(refused("nameTaken"));
  expect((await savedOf(who)).savedFilters).toHaveLength(2);
  await save(anna, "Dragons", dragons); // the names of another person do not count
  await forget(who);
});

test("there can be 50 saved filters, and the same call sent twice makes the fiftieth once", async () => {
  const who = await newPerson();
  for (let i = 1; i < contracts.MAX_SAVED; i++) await save(who, `Filter ${i}`, { query: `a ${i}` });
  const press = { name: "Filter 50", filters: { query: "last" } };
  const twice = await Promise.all([cards.saveFilter(who, call(press)), cards.saveFilter(who, call(press))]);
  expect(done(twice[0]!).data).toEqual(done(twice[1]!).data);
  expect(await cards.saveFilter(who, call({ name: "One more", filters: { query: "more" } }))).toEqual(refused("tooManySaved"));

  // The undo of a removal always works, also when another one has taken its place.
  const [first] = (await savedOf(who)).savedFilters;
  const { changeId } = done(await cards.removeFilter(who, call({ savedFilterId: first!.savedFilterId })));
  await save(who, "One more", { query: "more" });
  expect(await takeBack(who, changeId)).toMatchObject({ ok: true, data: { notes: [] } });
  const { savedFilters } = await savedOf(who);
  expect([savedFilters.length, savedFilters[0]]).toEqual([51, first]);
  await forget(who);
});

test("another name, only when it is free", async () => {
  const who = await newPerson();
  const [one] = [await save(who, "One", { query: "one" }), await save(who, "Two", { query: "two" })];
  expect(await cards.renameFilter(who, call({ savedFilterId: one, name: "TWO" }))).toEqual(refused("nameTaken"));
  done(await cards.renameFilter(who, call({ savedFilterId: one, name: "ONE" }))); // its own name with other capitals
  expect((await savedOf(who)).savedFilters.map(({ name }) => name)).toEqual(["ONE", "Two"]);
  for (const savedFilterId of [await idOf(mario, "saved_filter", "Blue Italian"), "999999"]) {
    expect(await cards.renameFilter(who, call({ savedFilterId, name: "Two" }))).toEqual(refused("notFound"));
    expect(await cards.changeFilter(who, call({ savedFilterId, filters: { query: "mago" } }))).toEqual(refused("notFound"));
    expect(await cards.removeFilter(who, call({ savedFilterId }))).toEqual(refused("notFound"));
  }
  await forget(who);
});

const change = async (who: Viewer, savedFilterId: string, query: string) => done(await cards.changeFilter(who, call({ savedFilterId, filters: { query } }))).changeId;

test("the undo of other filters gives back the ones of before, and a new name stays", async () => {
  const who = await completePerson();
  const id = await idOf(who, "saved_filter", "Blue Italian");
  const before = await tablesOf(who);
  const first = await change(who, id, "mago");
  expect(await change(who, id, "mago")).toBeNull(); // the same filters: nothing to take back
  expect(await takeBack(who, first)).toMatchObject({ ok: true });
  expectBack(await tablesOf(who), before);

  const again = await change(who, id, "mago");
  done(await cards.renameFilter(who, call({ savedFilterId: id, name: "Magicians" })));
  done(await takeBack(who, again));
  expect((await savedOf(who)).savedFilters).toMatchObject([{ name: "Magicians", filters: { query: "", languages: ["it"] } }]);
});

test("two changes of a filter go back only from the last one", async () => {
  const who = await newPerson();
  const id = await save(who, "Trial", { query: "one" });
  const [first, second] = [await change(who, id, "two"), await change(who, id, "three")];
  expect(await takeBack(who, first)).toEqual(undoRefused("superseded"));
  done(await takeBack(who, second));
  done(await takeBack(who, first));
  expect((await savedOf(who)).savedFilters).toMatchObject([{ filters: { query: "one" } }]);

  const third = await change(who, id, "four");
  const removed = done(await cards.removeFilter(who, call({ savedFilterId: id }))).changeId;
  expect(await takeBack(who, third)).toEqual(undoRefused("missing"));
  done(await takeBack(who, removed));
  done(await takeBack(who, third));
  expect((await savedOf(who)).savedFilters).toMatchObject([{ savedFilterId: id, filters: { query: "one" } }]);
  await forget(who);
});

test("a removed filter comes back in its place, with a number when its name was taken", async () => {
  const who = await completePerson();
  await save(who, "Later", { query: "later" });
  const id = await idOf(who, "saved_filter", "Blue Italian");
  const before = await tablesOf(who);
  const remove = async () => done(await cards.removeFilter(who, call({ savedFilterId: id }))).changeId;
  expect(await takeBack(who, await remove())).toMatchObject({ ok: true, data: { notes: [] } });
  expectBack(await tablesOf(who), before);

  const removed = await remove();
  await save(who, "blue italian", { query: "another" });
  expect(await takeBack(who, removed)).toMatchObject({ ok: true, data: { notes: [{ kind: "renamed", name: "Blue Italian (2)" }] } });
  expect((await savedOf(who)).savedFilters.map(({ name }) => name)).toEqual(["Blue Italian (2)", "Later", "blue italian"]);
});
