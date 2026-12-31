// How long the collections take with 10,000 kinds of owned copies, 8,000 of them in 25 collections, up to 4,000 in one. The limits are in "Speed" of 01-architecture.md:
// 200 ms for a page and 100 for a writing. Everything runs a second time with statistics that say one card for each collection: PostgreSQL believes it until
// a tenth of the table has changed, and then a wrong form of a query takes seconds (WU-47, "What the mock and the trial showed").
import { beforeAll, describe, expect, test, vi } from "vitest";
import type { z } from "zod";
import type * as contracts from "@/contracts/collections.ts";
import { undo } from "@/server/changes/changes.ts";
import * as collections from "@/server/collections/collections.ts";
import { db, sql } from "@/server/db.ts";
import { asOwner } from "./cards.ts";
import { customSet, make } from "./collections.help.ts";
import { call, done, mario } from "./help.ts";
import { quick, quickAndBack } from "./times.ts";

/** A whole new order, a new set, and the undos in a collection of 2,000 cards or more have no limit in the unit. Here they take less than a second. */
const [READING, WRITING, WHOLE] = [200, 100, 1000];
/** Collections of 4,000 and of 400 cards, one that completes a custom set of 2,000 places with 400 cards inside, and an empty one with the same set. */
let big: string, middling: string, custom: string, empty: string, customSetId: string;
let expansion: string;
/** Free copies, that are in no collection. */
let free: string[];
let printings: string[];

/** Many records at once, each with its pocket, as after many visits to the panel that adds cards. */
async function fillWith(collectionId: string, holdings: string[]) {
  await sql`INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity, added_at)
    SELECT ${collectionId}, h, 1, now() - (5000 - n) * interval '1 minute' FROM unnest(${holdings}::bigint[]) WITH ORDINALITY x (h, n)`.execute(db);
  await sql`INSERT INTO portfolio.binder_pocket (collection_id, page, pocket, variant_id)
    SELECT ${collectionId}, 1 + (n - 1) / 9, 1 + (n - 1) % 9, variant_id FROM (SELECT h.variant_id, row_number() OVER (ORDER BY min(i.added_at), h.variant_id) AS n
      FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id) WHERE i.collection_id = ${collectionId} GROUP BY h.variant_id) x`.execute(db);
}

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { rows } = await sql<{ h: string; p: string }>`SELECT h.holding_id::text AS h, v.printing_id::text AS p FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id)
    WHERE h.user_id = ${mario.userId} AND h.quantity > h.allocated AND NOT EXISTS (SELECT 1 FROM portfolio.collection_item i WHERE i.holding_id = h.holding_id) ORDER BY md5(h.holding_id::text)`.execute(db);
  [big, middling] = [await make(mario, "Four thousand"), await make(mario, "Four hundred")];
  await fillWith(big, rows.slice(0, 4000).map(({ h }) => h));
  await fillWith(middling, rows.slice(4000, 4400).map(({ h }) => h));
  const list = [...new Set(rows.slice(4400).map(({ p }) => p))];
  const { rows: others } = await sql<{ p: string }>`SELECT printing_id::text AS p FROM catalog.printing WHERE printing_id <> ALL (${list}::bigint[]) ORDER BY md5(printing_id::text) LIMIT 1500`.execute(db);
  printings = [...list.slice(0, 500), ...others.map(({ p }) => p)].sort();
  customSetId = await customSetOf(printings);
  [custom, empty] = [await make(mario, "Custom", { kind: "customSet", customSetId }), await make(mario, "Empty", { kind: "customSet", customSetId })];
  const inside = new Set(list.slice(0, 400));
  await fillWith(custom, rows.slice(4400).filter(({ p }) => inside.delete(p)).map(({ h }) => h));
  const { rows: [set] } = await sql<{ id: string }>`SELECT set_id::text AS id FROM catalog.printing GROUP BY 1, game_id ORDER BY count(*) DESC, 1 LIMIT 1`.execute(db);
  expansion = set!.id;
  free = (await sql<{ h: string }>`SELECT holding_id::text AS h FROM portfolio.holding
    WHERE user_id = ${mario.userId} AND allocated = 0 AND quantity > 0 ORDER BY md5(holding_id::text) LIMIT 500`.execute(db)).rows.map(({ h }) => h);
  expect([free.length, printings.length]).toEqual([500, 2000]);
}, 300_000);
const customSetOf = async (ids: string[]) => {
  const id = await customSet(mario, "Two thousand", []);
  await sql`INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position) SELECT ${id}, p, n FROM unnest(${ids}::bigint[]) WITH ORDINALITY x (p, n)`.execute(db);
  return id;
};

const statistics = {
  "right statistics": () => asOwner((owner) => owner.query("ANALYZE portfolio.collection, portfolio.collection_item, portfolio.binder_pocket, portfolio.holding, portfolio.custom_set_card")),
  "statistics that say one card for each collection": () =>
    asOwner(async (owner) => {
      for (const table of ["collection_item", "binder_pocket"]) {
        await owner.query("SELECT pg_clear_attribute_stats('portfolio', $1, 'collection_id', false)", [table]);
        await owner.query(`SELECT pg_restore_attribute_stats('schemaname', 'portfolio', 'relname', $1::text, 'attname', 'collection_id', 'inherited', false,
          'null_frac', 0::real, 'avg_width', 8, 'n_distinct', -1::real)`, [table]);
      }
      const { rows } = await owner.query("SELECT DISTINCT n_distinct FROM pg_stats WHERE schemaname = 'portfolio' AND tablename IN ('collection_item', 'binder_pocket') AND attname = 'collection_id'");
      expect(rows).toEqual([{ n_distinct: -1 }]);
    }),
};

test("24 pages of the free copies are the same as in one plain sort", async () => {
  const { rows } = await sql<{ h: string }>`
    SELECT h.holding_id::text AS h FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) LEFT JOIN catalog.printing_search s USING (printing_id)
      JOIN market.card_condition d USING (condition_code)
     WHERE h.user_id = ${mario.userId} AND h.quantity > h.allocated ORDER BY s.order_en, h.variant_id, d.sort_order, h.holding_id LIMIT 24 * 60`.execute(db);
  const pages = [];
  for (let page = 1; page <= 24; page++) pages.push(...done(await collections.offer(mario, { collectionId: big, order: "name", page })).data.items);
  expect(pages.map(({ holdingId }) => holdingId)).toEqual(rows.map(({ h }) => h));
});

test("500 chosen cards of three games in a collection of Magic: only those of Magic go in, and all of them come out", async () => {
  const { rows: [magic] } = await sql<{ cards: number }>`SELECT count(*)::int AS cards FROM portfolio.holding JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing USING (printing_id)
    JOIN catalog.game g USING (game_id) WHERE holding_id = ANY (${free}::bigint[]) AND g.code = 'magic'`.execute(db);
  const collectionId = await make(mario, "Only Magic", { kind: "game", game: "magic" });
  const { data, changeId } = done(await collections.putIn(mario, call({ collectionId, cards: free.map((holdingId) => ({ holdingId, quantity: 1 })) })));
  expect(data.copies).toBe(magic!.cards);
  expect(data.copies).toBeLessThan(500);
  expect(done(await undo(mario, call({ changeId: changeId! }))).data.notes).toEqual([]);
  expect(done(await collections.remove(mario, call({ collectionId }))).data).toEqual({ copies: 0 });
});

type Readings = keyof typeof collections;
describe.each(Object.entries(statistics))("with %s", (_, prepare) => {
  beforeAll(prepare);

  const readings: [string, Readings, () => object][] = [
    ["the list", "list", () => ({})],
    ["the list of one game", "list", () => ({ game: "magic" })],
    ["the pool", "pool", () => ({})],
    ["the names", "names", () => ({})],
    ["one of 4,000", "one", () => ({ collectionId: big })],
    ["one with a custom set", "one", () => ({ collectionId: custom, game: "magic" })],
    ...(["hand", "value", "name", "number", "recent"] as const).map(
      (order): [string, Readings, () => object] => [`eight pages of 4,000, by ${order}`, "binder", () => ({ collectionId: big, order, from: 200, pages: 8 })]),
    ["eight pages of 400", "binder", () => ({ collectionId: middling, pages: 8 })],
    ["one game of 4,000", "binder", () => ({ collectionId: big, game: "pokemon", pages: 8 })],
    ["a search in 4,000", "binder", () => ({ collectionId: big, search: "a", pages: 8 })],
    ["500 cards to find in 4,000", "binder", () => ({ collectionId: big, find: free, pages: 8 })],
    ["2,000 places", "binder", () => ({ collectionId: custom, from: 100, pages: 8 })],
    ["a search in 2,000 places", "binder", () => ({ collectionId: empty, search: "dragon", pages: 8 })],
    ["the table of 4,000", "copies", () => ({ collectionId: big, page: 30 })],
    ["the table of 4,000 by value", "copies", () => ({ collectionId: big, order: "value" })],
    ["the table of 2,000 places", "copies", () => ({ collectionId: custom, page: 20 })],
    ...(["value", "name", "number", "recent"] as const).map((order): [string, Readings, () => object] => [`the free copies by ${order}`, "offer", () => ({ collectionId: big, order })]),
    ["a search in the free copies", "offer", () => ({ collectionId: big, search: "dragon", order: "name" })],
    ["the last page of the free copies", "offer", () => ({ collectionId: big, page: 90 })],
    ["the free copies for a custom set", "offer", () => ({ collectionId: empty })],
    ["the cover with another set", "preview", () => ({ collectionId: big, completes: { kind: "customSet", customSetId } })],
    ["the collections for a card", "takingCard", () => ({ printingId: printings[0] })],
    ["the collections for 500 cards", "takingCopies", () => ({ holdingIds: free })],
    ["the sets to complete", "setsToComplete", () => ({})],
    ["a search in the sets to complete", "setsToComplete", () => ({ search: "set 1", game: "magic" })],
  ];
  test.each(readings)("%s", async (name, operation, input) => {
    const read = collections[operation] as unknown as (viewer: typeof mario, input: object) => Promise<Parameters<typeof done>[0]>;
    await quick(READING, name, async () => done(await read(mario, input())));
  });

  type Update = Omit<z.input<typeof contracts.update.input>, "collectionId">;
  type Answer = { ok: true; data: unknown; changeId: string | null } | { ok: false; error: { code: string; details: unknown } };
  const cards = (count: number) => free.slice(0, count).map((holdingId) => ({ holdingId, quantity: 1 }));
  const inside = async (id: string, count: number) =>
    (await sql<{ holdingId: string; quantity: null }>`
      SELECT holding_id::text AS "holdingId", NULL AS quantity FROM portfolio.collection_item WHERE collection_id = ${id} ORDER BY added_at, holding_id LIMIT ${count}`.execute(db)).rows;
  const update = (collectionId: string, input: Update) => collections.update(mario, call({ collectionId, ...input }));
  /** A new set for a whole collection: the question, and then the yes. */
  const newSet = async (collectionId: string, completes: Update["completes"]) => {
    const question = await update(collectionId, { completes });
    return question.ok || question.error.code !== "cardsDoNotFit" ? question : update(collectionId, { completes, leaving: (question.error.details as { copies: number }).copies });
  };
  const pocket = async (id: string, at: number) =>
    (await sql<{ v: string }>`SELECT variant_id::text AS v FROM portfolio.binder_pocket WHERE collection_id = ${id} AND page = ${Math.ceil(at / 9)} AND pocket = ${((at - 1) % 9) + 1}`.execute(db)).rows[0]!.v;
  const swap = async (id: string) =>
    collections.moveCard(mario, call({ collectionId: id, card: await pocket(id, 1), from: { page: 1, pocket: 1 }, to: { page: 2, pocket: 1 }, other: await pocket(id, 10) }));

  /** With the limit of the writing and the one of its undo. */
  const writings: [string, () => Promise<Answer>, number, number][] = [
    ["a new collection", () => collections.create(mario, call({ name: "New", description: "", hue: 10, takes: { kind: "customSet", customSetId } })), WRITING, WRITING],
    ["one copy in 400", () => collections.putIn(mario, call({ collectionId: middling, cards: cards(1) })), WRITING, WRITING],
    ["one copy in 4,000", () => collections.putIn(mario, call({ collectionId: big, cards: cards(1) })), WRITING, WHOLE],
    ["500 copies in 400", () => collections.putIn(mario, call({ collectionId: middling, cards: cards(500) })), WRITING, WRITING],
    ["500 copies in 4,000", () => collections.putIn(mario, call({ collectionId: big, cards: cards(500) })), WRITING, WHOLE],
    ["one copy out of 4,000", async () => collections.takeOut(mario, call({ collectionId: big, cards: await inside(big, 1) })), WRITING, WHOLE],
    ["200 copies out of 400", async () => collections.takeOut(mario, call({ collectionId: middling, cards: await inside(middling, 200) })), WRITING, WRITING],
    ["500 copies out of 4,000", async () => collections.takeOut(mario, call({ collectionId: big, cards: await inside(big, 500) })), WRITING, WHOLE],
    ["the places of a custom set", () => collections.fill(mario, call({ collectionId: custom })), WRITING, WRITING],
    ["two cards swapped in 400", () => swap(middling), WRITING, WRITING],
    ["two cards swapped in 4,000", () => swap(big), WRITING, WHOLE],
    ["a new name for 4,000 cards", () => update(big, { name: "Another name", hue: 99 }), WRITING, WRITING],
    ["a new order of 400 cards", () => collections.keepOrder(mario, call({ collectionId: middling, order: "value" })), WRITING, WRITING],
    ["a new order of 4,000 cards", () => collections.keepOrder(mario, call({ collectionId: big, order: "value" })), WHOLE, WHOLE],
    ["no custom set any more for 400 cards", () => update(custom, { completes: null }), WRITING, WRITING],
    ["an expansion for 4,000 cards, question and yes", () => newSet(big, { kind: "set", setId: expansion }), WHOLE, WHOLE],
  ];
  test.each(writings)("%s, and back", (name, write, limit, back) => quickAndBack(limit, name, write, back));
});

// JavaScript follows the changes, so while it works the app answers nobody.
test("one of 4,000 additions made one by one is taken back", async () => {
  const { rows } = await sql<{ id: string }>`
    INSERT INTO portfolio.change (user_id, change_id, operation, made_at, before)
    SELECT ${mario.userId}, gen_random_uuid(), 'collections.putIn', now() - (5000 - b.at) * interval '1 second', jsonb_build_object('collectionId', ${big}::text, 'moves', jsonb_build_object(${big}::text,
             jsonb_build_object('in', jsonb_build_array(jsonb_build_object('h', i.holding_id::text, 'n', 1)), 'pockets', jsonb_build_array(jsonb_build_object('v', b.variant_id::text, 'was', NULL, 'now', b.at)))))
      FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id)
      JOIN (SELECT variant_id, (page - 1) * 9 + pocket AS at FROM portfolio.binder_pocket WHERE collection_id = ${big}) b USING (variant_id) WHERE i.collection_id = ${big}
    RETURNING change_id AS id`.execute(db);
  expect(rows.length).toBeGreaterThan(3900);
  await quick(3 * WRITING, "one of 4,000 additions, taken back", async (turn) => expect(done(await undo(mario, call({ changeId: rows[500 * (turn + 1)]!.id }))).data.notes).toEqual([]));
});
