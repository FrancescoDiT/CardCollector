// How long the catalogue takes with 163,000 cards and 10,000 kinds of owned copies. The limits are in "Speed" of 01-architecture.md: 150 ms for a search.
import { beforeAll, expect, test, vi } from "vitest";
import { lookUp } from "@/server/catalogue/by-code.ts";
import * as catalogue from "@/server/catalogue/catalogue.ts";
import { db, sql } from "@/server/db.ts";
import { rarityTells } from "@/server/sql/printing.ts";
import { done, mario } from "./help.ts";
import { quick } from "./times.ts";

const SEARCH = 150;
type Codes = { set: string; number: string }[];
let ids: string[];
let codes: Codes;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ids = (await sql<{ id: string }>`SELECT printing_id AS id FROM catalog.printing WHERE printing_id % 97 = 3 ORDER BY 1 LIMIT 500`.execute(db)).rows.map(({ id }) => id);
  codes = (await sql<Codes[number]>`
    SELECT s.code AS set, split_part('-' || p.collector_number, '-', -1) AS number FROM catalog.printing p JOIN catalog.card_set s USING (set_id) ORDER BY md5(p.printing_id::text) LIMIT 2000`.execute(db)).rows;
});

// "a" is in 140,000 cards, "00" in 14,000, and no index helps with them
test.each(["a", "00", "1", "a e i", "dragon", "blue dragon", "006/165", "nobody has this"])("the three searches of %s", async (query) => {
  await quick(SEARCH, `the versions of "${query}"`, async () => done(await catalogue.search(mario, { query })));
  await quick(SEARCH, `the cards of "${query}" for a set`, async () => done(await catalogue.searchForSet(mario, { query })));
  await quick(SEARCH, `everything with "${query}"`, async () => done(await catalogue.everything(mario, { query })));
});

test("in one game, on the last page and in the collections of each game", async () => {
  expect(done(await catalogue.search(mario, { query: "a", page: 20 })).data.items).toHaveLength(60);
  await quick(SEARCH, "the last page", async () => done(await catalogue.search(mario, { query: "a", page: 20 })));
  await quick(SEARCH, "one game", async () => done(await catalogue.search(mario, { query: "a", game: "pokemon" })));
  const { rows } = await sql<{ id: string }>`SELECT DISTINCT ON (game_id) collection_id AS id FROM portfolio.collection WHERE user_id = ${mario.userId} ORDER BY game_id`.execute(db);
  expect(rows).toHaveLength(4); // one takes every game
  for (const { id } of rows) await quick(SEARCH, "for a collection", async () => done(await catalogue.search(mario, { query: "a", collectionId: id })));
});

test("500 cards by their ids, and one card with its versions", async () => {
  expect(done(await catalogue.cards(mario, { printingIds: ids })).data.cards).toHaveLength(500);
  await quick(200, "500 cards", async () => done(await catalogue.cards(mario, { printingIds: ids })));
  await quick(50, "the versions of a card", async () => done(await catalogue.versions(mario, { printingId: ids[0]! })));
});

test("one code while it is typed, and all the ones of a file", async () => {
  expect((await lookUp(codes)).filter(({ cards }) => cards.length === 0)).toEqual([]);
  await quick(50, "a code", async () => done(await catalogue.byCode(mario, codes[0]!)));
  await quick(2000, "2,000 codes", () => lookUp(codes));
});

test("the rarity beside 2,000 codes", async () => {
  const work = () => sql`SELECT count(*) FILTER (WHERE ${rarityTells("p")}) FROM (SELECT * FROM catalog.printing ORDER BY printing_id LIMIT 2000) p`.execute(db);
  await quick(100, "the rarity beside 2,000 codes", work);
});
