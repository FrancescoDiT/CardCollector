// How long the custom sets take with 10,000 kinds of owned copies and sets of up to 2,000 cards. The limits are in "Speed" of 01-architecture.md: 200 ms for a page and
// 100 for a writing. Everything runs a second time with statistics that say one card for each set and for each collection, as in collections.large.test.ts.
import { beforeAll, describe, expect, test, vi } from "vitest";
import * as collections from "@/server/collections/collections.ts";
import * as customSets from "@/server/custom-sets/custom-sets.ts";
import { db, sql } from "@/server/db.ts";
import { asOwner } from "./cards.ts";
import { make } from "./collections.help.ts";
import { call, done, mario } from "./help.ts";
import { quick, quickAndBack } from "./times.ts";

/** The undo of a list of 2,000 cards that are all in one collection has no limit in the unit, which measured up to 800 ms. */
const [READING, WRITING, FULL, WHOLE] = [200, 100, 200, 1000];
type Set = { id: string; cards: string[] };
/** Sets of 60, 500 and 2,000 cards. A collection has 400 cards of the second one, and half of the third is owned. `full` has 2,000 cards, all in one collection. */
let sixty: Set, middling: Set, large: Set, full: Set;
/** A collection of 4,000 cards. */
let big: string;

const listOf = (cards: string[]) => ({ description: "", cards });
async function newSet(name: string, cards: string[]): Promise<Set> {
  return { id: done(await customSets.create(mario, call({ name, ...listOf(cards) }))).data.customSetId, cards };
}
async function put(collectionId: string, holdings: string[]) {
  for (let from = 0; from < holdings.length; from += 500)
    done(await collections.putIn(mario, call({ collectionId, cards: holdings.slice(from, from + 500).map((holdingId) => ({ holdingId, quantity: 1 })) })));
}

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  // One free copy of each owned card, in an order that is always the same
  const { rows: owned } = await sql<{ h: string; p: string }>`
    SELECT h, p::text AS p FROM (SELECT DISTINCT ON (v.printing_id) h.holding_id::text AS h, v.printing_id AS p FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id)
      WHERE h.user_id = ${mario.userId} AND h.quantity > h.allocated ORDER BY v.printing_id, h.quantity - h.allocated DESC, h.holding_id) x ORDER BY md5(p::text)`.execute(db);
  const { rows: missing } = await sql<{ p: string }>`
    SELECT p.printing_id::text AS p FROM catalog.printing p WHERE EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id)
       AND NOT EXISTS (SELECT 1 FROM catalog.printing_variant v JOIN portfolio.holding h USING (variant_id) WHERE v.printing_id = p.printing_id AND h.user_id = ${mario.userId})
     ORDER BY md5(p.printing_id::text) LIMIT 1200`.execute(db);
  const [has, not] = [owned.map(({ p }) => p), missing.map(({ p }) => p)];
  const mixed = (count: number, half: number) => [...has.slice(0, half), ...not.slice(0, count - half)].sort();
  [sixty, middling, large, full] = [
    await newSet("Sixty", mixed(60, 30)), await newSet("Middling", mixed(500, 400)), await newSet("Large", mixed(2000, 1000)), await newSet("Full", has.slice(400, 2400).sort())];
  await put(await make(mario, "For the middling", { kind: "customSet", customSetId: middling.id }), owned.slice(0, 400).map(({ h }) => h));
  await put(await make(mario, "For the full", { kind: "customSet", customSetId: full.id }), owned.slice(400, 2400).map(({ h }) => h));
  big = await make(mario, "Four thousand");
  await put(big, owned.slice(2400, 6400).map(({ h }) => h));
  expect([sixty, middling, large, full].map(({ cards }) => cards.length)).toEqual([60, 500, 2000, 2000]);
  expect(owned.length).toBeGreaterThan(6400);
}, 300_000);

const COLUMNS = [["collection_item", "collection_id"], ["binder_pocket", "collection_id"], ["custom_set_card", "custom_set_id"]] as const;
const statistics = {
  "right statistics": () => asOwner((owner) => owner.query("ANALYZE portfolio.collection, portfolio.collection_item, portfolio.binder_pocket, portfolio.holding, portfolio.custom_set_card")),
  "statistics that say one card for each set": () =>
    asOwner(async (owner) => {
      for (const [table, column] of COLUMNS) {
        await owner.query("SELECT pg_clear_attribute_stats('portfolio', $1, $2, false)", [table, column]);
        await owner.query(`SELECT pg_restore_attribute_stats('schemaname', 'portfolio', 'relname', $1::text, 'attname', $2::text, 'inherited', false,
          'null_frac', 0::real, 'avg_width', 8, 'n_distinct', -1::real)`, [table, column]);
      }
    }),
};

describe.each(Object.entries(statistics))("with %s", (_, prepare) => {
  beforeAll(prepare);

  const page = (set: () => Set): [string, () => Promise<Answer>][] => [
    ["the page without its cards", () => customSets.one(mario, { customSetId: set().id })],
    ["60 rows of its cards", () => customSets.checklist(mario, { customSetId: set().id })],
    ["60 rows of its missing cards", () => customSets.checklist(mario, { customSetId: set().id, show: "missing" })],
    ["the missing ones for a text", () => customSets.missing(mario, { customSetId: set().id })],
    ["the window", () => customSets.draft(mario, { from: { kind: "customSet", customSetId: set().id } })],
  ];
  type Answer = { ok: true; data: unknown; changeId: string | null } | { ok: false; error: { code: string; details: unknown } };
  const readings: [string, () => Promise<Answer>][] = [
    ...page(() => sixty).map(([name, read]): [string, () => Promise<Answer>] => [`60 cards: ${name}`, read]),
    ...page(() => middling).map(([name, read]): [string, () => Promise<Answer>] => [`500 cards: ${name}`, read]),
    ...page(() => large).map(([name, read]): [string, () => Promise<Answer>] => [`2,000 cards: ${name}`, read]),
    ...page(() => full).map(([name, read]): [string, () => Promise<Answer>] => [`2,000 owned cards: ${name}`, read]),
    ["the list", () => customSets.list(mario, {})],
    ["the list with a search and a game", () => customSets.list(mario, { search: "l", game: "magic", ownedOnly: true })],
    ["the window from a collection of 4,000", () => customSets.draft(mario, { from: { kind: "collection", collectionId: big } })],
  ];
  test.each(readings)("%s", (name, read) => quick(READING, name, async () => done(await read())));

  const change = ({ id }: Set, name: string, cards: string[], leaving = 0) => customSets.update(mario, call({ customSetId: id, name, ...listOf(cards), leaving }));
  /** Every second card leaves. The question, and then the yes. */
  const half = async (set: Set, name: string) => {
    const cards = set.cards.filter((_, i) => i % 2 === 0);
    const question = await change(set, name, cards);
    if (question.ok || question.error.code !== "cardsDoNotFit") throw new Error("no question");
    return change(set, name, cards, (question.error.details as { copies: number }).copies);
  };
  /** With the limit of the writing and the one of its undo. The question and the yes are two writings. */
  const writings: [string, () => Promise<Answer>, number, number][] = [
    ["a new set of 2,000 cards", () => customSets.create(mario, call({ name: "New", ...listOf(large.cards) })), WRITING, WRITING],
    ["2,000 cards upside down", () => change(large, "Large", large.cards.toReversed()), WRITING, WRITING],
    ["500 cards upside down, 400 in a collection", () => change(middling, "Middling", middling.cards.toReversed()), WRITING, WRITING],
    ["half of 500 cards leave, question and yes", () => half(middling, "Middling"), 2 * WRITING, WRITING],
    ["a new name for 500 cards", () => change(middling, "Another name", middling.cards), WRITING, WRITING],
    ["the set of 500 cards deleted", () => customSets.remove(mario, call({ customSetId: middling.id })), WRITING, WRITING],
    ["1,000 missing cards on the wishlist", () => customSets.wishMissing(mario, call({ customSetId: large.id })), WRITING, WRITING],
    ["2,000 cards of a collection upside down", () => change(full, "Full", full.cards.toReversed()), FULL, WHOLE],
    ["half of 2,000 cards of a collection leave, question and yes", () => half(full, "Full"), 2 * FULL, WHOLE],
    ["the set of 2,000 cards of a collection deleted", () => customSets.remove(mario, call({ customSetId: full.id })), FULL, WHOLE],
  ];
  test.each(writings)("%s, and back", (name, write, limit, back) => quickAndBack(limit, name, write, back));
});

test("a collection of more cards than a set can have fills the window, and says how many are left out", async () => {
  const { cards, leftOut } = done(await customSets.draft(mario, { from: { kind: "collection", collectionId: big } })).data;
  expect([cards.length, leftOut]).toEqual([2000, 2000]);
});
