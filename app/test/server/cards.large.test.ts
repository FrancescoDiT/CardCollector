// How long the page of the cards takes with 10,000 kinds of copies. The limits are in "Speed" of 01-architecture.md: 200 ms for the list, 100 ms for a change.
import { beforeAll, expect, test, vi } from "vitest";
import type { z } from "zod";
import { FilterGroup, type Direction, type Filters, type Sort } from "@/contracts/cards.ts";
import * as cards from "@/server/cards/cards.ts";
import { ownedCards, ownedCardsById } from "@/server/cards/owned-cards.ts";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import { self } from "@/server/subject.ts";
import { call, done, mario } from "./help.ts";
import { quick, quickAndBack } from "./times.ts";

const [LIST, CHANGE] = [200, 100];
type Chosen = z.input<typeof Filters>;
let mine: { collection: string; place: string };

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { rows } = await sql<typeof mine>`
    SELECT (SELECT collection_id::text FROM portfolio.collection_item JOIN portfolio.collection USING (collection_id)
             WHERE user_id = 1 GROUP BY 1 ORDER BY count(*) DESC LIMIT 1) AS collection,
           (SELECT min(place_id)::text FROM portfolio.place WHERE user_id = 1) AS place`.execute(db);
  mine = rows[0]!;
});

const list = (filters: Chosen, asked: { sort?: Sort; direction?: Direction; game?: "magic"; page?: number } = {}) =>
  quick(LIST, `the list ${JSON.stringify({ ...filters, ...asked })}`, async () => done(await cards.list(mario, { filters, ...asked })));

test("the whole list in every order, and its last page", async () => {
  const { summary, total, pages } = done(await cards.list(mario, { filters: {} })).data;
  expect(total).toBe(10_000);
  expect(summary.copies).toBeGreaterThan(total);
  for (const sort of ["added", "value", "price", "name", "number", "quantity"] as const) await list({}, { sort });
  await list({}, { page: pages });
});

test("the list with the filters", async () => {
  const { collection, place } = mine;
  const all: Chosen[] = [
    { query: "a" }, { query: "dragon" }, { collections: [collection] }, { collections: ["none"] }, { places: [place] }, { free: true, places: [place] },
    {
      query: "a", collections: [collection, "none"], free: true, places: [place, "none"],
      languages: ["it", "en"], conditions: ["NM", "MT"], finishes: ["normal-none", "foil-none", "holo-none"],
    },
  ];
  for (const filters of all) await list(filters);
  await list({}, { game: "magic" });
});

test("the binder, from its first pages to the last ones", async () => {
  const binder = (filters: Chosen, asked: { sort?: Sort; from?: number } = {}) =>
    quick(LIST, `the binder ${JSON.stringify({ ...filters, ...asked })}`, async () => done(await cards.binder(mario, { filters, ...asked })));
  const { pages } = done(await cards.binder(mario, { filters: {} })).data;
  await binder({});
  await binder({}, { from: pages - 3 });
  await binder({}, { sort: "number" });
  await binder({ collections: [mine.collection] });
});

test("the choices with their numbers, one group and all of them, and what helps an empty list", async () => {
  const { collection, place } = mine;
  for (const filters of [{}, { query: "a", places: [place], collections: [collection, "none"], languages: ["it"] }] satisfies Chosen[]) {
    for (const groups of [...FilterGroup.options.map((group) => [group]), [...FilterGroup.options]]) {
      await quick(LIST, `the choices of ${groups.length > 1 ? "every group" : groups[0]}`, async () => done(await cards.options(mario, { filters, groups })));
    }
  }
  const nobody: Chosen = { query: "nobody has this", collections: [collection], places: [place], free: true, languages: ["it"], conditions: ["PO"] };
  expect(done(await cards.list(mario, { filters: nobody })).data.empty).toMatchObject({ why: "filters" });
  await list(nobody, { game: "magic" });
});

test("select all, the bar of 500 cards, and the rows for other pages", async () => {
  const { holdingIds } = done(await cards.ids(mario, { filters: {}, sort: "value" })).data;
  expect(holdingIds).toHaveLength(500);
  await quick(LIST, "select all", async () => done(await cards.ids(mario, { filters: {}, sort: "value" })));
  await quick(CHANGE, "the bar of 500 cards", async () => done(await cards.selection(mario, { holdingIds, filters: { query: "a", places: [mine.place] } })));
  await quick(CHANGE, "500 rows for other pages", () => ownedCardsById(self(mario), mario, holdingIds));
  const { filters } = done(await cards.list(mario, { filters: { query: "legend dragon" } })).data;
  await quick(LIST, "a page for other pages", () => ownedCards(self(mario), mario, { filters, game: null, sort: "value", direction: null, page: 1, withSetNames: true }));
});

test("50 saved filters with their numbers, and their changes", async () => {
  await sql`DELETE FROM portfolio.saved_filter WHERE user_id = 1`.execute(db);
  const { collection, place } = mine;
  const some: Chosen[] = [
    { query: "a" }, { places: [place] }, { collections: [collection], languages: ["it"] },
    { free: true, places: ["none"] }, { query: "dragon", conditions: ["NM", "MT"] }, { collections: ["none"], free: true },
  ];
  for (let i = 0; i < 50; i++) done(await cards.saveFilter(mario, call({ name: `Filter ${i}`, filters: some[i % some.length]! })));
  await quick(LIST, "50 saved filters", async () => done(await cards.savedFilters(mario, {})));

  const { savedFilterId } = done(await cards.savedFilters(mario, {})).data.savedFilters[0]!;
  await quick(CHANGE, "a new name for a filter", async (turn) => done(await cards.renameFilter(mario, call({ savedFilterId, name: `Name ${turn}` }))));
  const changes: string[] = [];
  await quick(CHANGE, "another filter", async (turn) => changes.push(done(await cards.changeFilter(mario, call({ savedFilterId, filters: { query: `a ${turn}` } }))).changeId!));
  await quick(CHANGE, "another filter, and back", async () => done(await undo(mario, call({ changeId: changes.pop()! }))));
  await quickAndBack(CHANGE, "a filter removed", () => cards.removeFilter(mario, call({ savedFilterId })));
});
