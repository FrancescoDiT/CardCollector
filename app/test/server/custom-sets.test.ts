// The custom sets: what a person reads of them, and what a change of a list does to the collections that complete it (WU-48). Many changes one after the other, with
// copies and pockets, are in moves.test.ts.
import { beforeAll, describe, expect, test, vi } from "vitest";
import type { z } from "zod";
import type * as contracts from "@/contracts/custom-sets.ts";
import { undo } from "@/server/changes/changes.ts";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import * as customSets from "@/server/custom-sets/custom-sets.ts";
import { customSetsOf } from "@/server/custom-sets/owned.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { self } from "@/server/subject.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import { version, type Version } from "./cards.ts";
import { cardsOf, make, pages, put, takeAllOut, twoExpansions } from "./collections.help.ts";
import { thingsOf } from "./every.ts";
import { anna, call, done, mario, newPerson, own, refused } from "./help.ts";
import { completePerson, expectBack, tablesOf } from "./tables.ts";

let magic: (n: number, words?: string) => Promise<Version>, pokemon: (n: number) => Promise<Version>;
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});

type Draft = z.input<typeof contracts.draft.input>["from"];
type Update = z.input<typeof contracts.update.input>;
const printings = (cards: Version[]) => cards.map(({ printingId }) => printingId);
const create = async (who: Viewer, name: string, cards: Version[], description = "") => {
  const { data, changeId } = done(await customSets.create(who, call({ name, description, cards: printings(cards) })));
  return { id: data.customSetId, changeId };
};
const completing = (customSetId: string) => ({ kind: "customSet" as const, customSetId });
const one = async (who: Viewer, customSetId: string) => done(await customSets.one(who, { customSetId })).data;
const checklist = async (who: Viewer, customSetId: string, show: "all" | "owned" | "missing" = "all", page = 1) => done(await customSets.checklist(who, { customSetId, show, page })).data;
const draft = async (who: Viewer, from: Draft) => done(await customSets.draft(who, { from })).data;
/** Name, description and list as they are, with what is given in their place. */
const update = async (who: Viewer, customSetId: string, input: Partial<Omit<Update, "customSetId">>) => {
  const { name, description, cards } = await draft(who, completing(customSetId));
  return customSets.update(who, call({ customSetId, name, description, cards: cards.map(({ printingId }) => printingId), ...input }));
};
const change = async (...input: Parameters<typeof update>) => done(await update(...input));
const back = async (who: Viewer, { changeId }: { changeId: string | null }) => done(await undo(who, call({ changeId: changeId! }))).data.notes;
const refusedBack = (who: Viewer, { changeId }: { changeId: string | null }) => undo(who, call({ changeId: changeId! }));
const no = (reason: "missing" | "superseded", of: { collectionId: string; name: string }[] = []) => refused("undoRefused", { reason, copies: null, collections: of });
const numbers = (cards: { number: string }[]) => cards.map(({ number }) => number).join(" ");

// ---------- readings ----------

test("a new person has no set, and the window opens empty", async () => {
  const who = await newPerson();
  expect(done(await customSets.list(who, {})).data).toEqual({ customSets: [], all: 0 });
  expect(await draft(who, { kind: "nothing" })).toEqual({ name: "", description: "", cards: [], leftOut: 0, otherNames: [] });
});

test("the list has the sets in the order they were made, chosen by game, words and owned cards, with the numbers of every game", async () => {
  const who = await newPerson();
  const zeta = await create(who, "Zeta", [await magic(3), await pokemon(2), await magic(1), await pokemon(1)], "Città perduta");
  const alpha = await create(who, "alpha", [await pokemon(5)]);
  await own(who, (await magic(1, "foil")).variantId, 3);
  await own(who, (await pokemon(1)).variantId);
  const list = async (input: Parameters<typeof customSets.list>[1]) => done(await customSets.list(who, input)).data;
  const all = await list({});
  expect(all).toMatchObject({ all: 2, customSets: [{ customSetId: zeta.id, name: "Zeta", games: ["pokemon", "magic"], cards: 4, owned: 2 }, { customSetId: alpha.id, cards: 1, owned: 0 }] });
  expect(all.customSets.map(({ top }) => numbers(top))).toEqual(["3 2 1", "5"]);
  expect(await list({ game: "magic" })).toEqual({ all: 2, customSets: all.customSets.slice(0, 1) });
  expect(await list({ game: "yugioh" })).toEqual({ all: 2, customSets: [] });
  expect(await list({ ownedOnly: true })).toEqual({ all: 2, customSets: all.customSets.slice(0, 1) });
  expect(await list({ search: "PERDUTA citta" })).toEqual({ all: 2, customSets: all.customSets.slice(0, 1) });
  expect(await list({ search: "alph" })).toEqual({ all: 2, customSets: all.customSets.slice(1) });
  expect(await list({ search: "100%" })).toEqual({ all: 2, customSets: [] });
  // For the page of a deleted user, which has only some of them
  const every = { game: null, search: "", ownedOnly: false };
  expect(await customSetsOf(self(who), who, every, [alpha.id])).toEqual(all.customSets.slice(1));
  expect(await customSetsOf(self(anna), anna, every, [alpha.id])).toEqual([]);
});

test("one set: every copy has its value, and each missing card costs its cheapest version", async () => {
  const who = await newPerson();
  // Magic 1 to 3 cost 1, 2 and 3 euro, their foil versions 101, 102 and 103
  const without = await version("TMRW-EN001");
  const { id } = await create(who, "Prices", [await magic(1), await magic(2), await magic(3), without, await pokemon(1)], "Some words");
  await own(who, (await magic(1, "foil")).variantId);
  const [first, second] = [await make(who, "B", completing(id)), await make(who, "A", completing(id))];
  await put(who, first, await own(who, (await magic(1)).variantId, 2));
  expect(await one(who, id)).toEqual({
    customSetId: id, name: "Prices", description: "Some words", games: ["yugioh", "pokemon", "magic"], createdAt: expect.any(String), cards: 5, owned: 1,
    value: { value: "103.00", priced: 3, unpriced: 0 }, cost: { value: "56.00", priced: 3, unpriced: 1 },
    collections: [{ collectionId: first, name: "B", hue: 10, have: 1 }, { collectionId: second, name: "A", hue: 10, have: 0 }],
  });
  // The cost is the sum of what the text says of the missing cards
  const { cards } = done(await customSets.missing(who, { customSetId: id })).data;
  expect(cards.map(({ code, lowest }) => [code, lowest])).toEqual([["MM 2", "2.00"], ["MM 3", "3.00"], ["TMRW-EN001", null], ["PP 1", "51.00"]]);
  expect(cards[0]).toMatchObject({ name: { text: "Wizard h 2", lang: "en" }, setName: { text: "Many cards", lang: "en" }, rarity: "Common" });
  await own(who, without.variantId);
  expect(await one(who, id)).toMatchObject({ owned: 2, value: { value: "103.00", priced: 3, unpriced: 1 }, cost: { value: "56.00", priced: 3, unpriced: 0 } });
  // In the currency of who looks
  const { rows: [rate] } = await sql<{ usd: string }>`SELECT round(market.convert(56, 'EUR', 'USD', current_date), 2)::text AS usd`.execute(db);
  expect(done(await customSets.one({ ...who, currency: "USD" }, { customSetId: id })).data.cost).toEqual({ value: rate!.usd, priced: 3, unpriced: 0 });
});

test("the cards of a set: the four numbers, the version to open, another version of a missing card, the wishes", async () => {
  const who = await newPerson();
  const [ash, starlight] = [await version("RA05-EN057", null, { rarity: "Secret Rare" }), await version("BLCR-EN101", null, { rarity: "Starlight Rare" })];
  const charizard = await version("MEW 199");
  const { id } = await create(who, "Many", [await magic(1), starlight, charizard, await magic(2)]);
  const first = await checklist(who, id);
  expect(first).toMatchObject({ page: 1, pages: 1, total: 4, counts: { all: 4, owned: 0, missing: 4, toWish: 4 } });
  // Nothing is owned: the cheapest version to buy
  expect(first.items[0]).toEqual({
    printing: expect.objectContaining({ code: "MM 1" }), version: expect.objectContaining({ variantId: (await magic(1)).variantId, finish: "normal" }),
    rarityTells: false, copies: 0, value: null, lowest: "1.00", otherVersion: false, wishIds: [],
  });
  await own(who, (await magic(1)).variantId, 2);
  await own(who, (await magic(1, "foil")).variantId);
  await own(who, ash.variantId); // the same card in another set
  await own(who, (await version("MEW 006")).variantId); // the same in Pokémon, where it is another card of the source with the same name
  const wish = async (input: { printingId: string; variantId?: string }) => done(await wishes.add(who, call(input))).data.wishIds;
  const ids = [...(await wish({ printingId: (await magic(2)).printingId })), ...(await wish({ printingId: (await magic(2)).printingId, variantId: (await magic(2, "foil")).variantId }))];
  const now = await checklist(who, id);
  expect(now.counts).toEqual({ all: 4, owned: 1, missing: 3, toWish: 2 });
  // The most precious one that is owned, and the value of all the copies
  expect(now.items[0]).toMatchObject({ version: { variantId: (await magic(1, "foil")).variantId }, copies: 3, value: "103.00", lowest: "1.00", otherVersion: false });
  expect(now.items.map(({ otherVersion, rarityTells }) => [otherVersion, rarityTells])).toEqual([[false, false], [true, true], [true, false], [false, false]]);
  expect(now.items[3]!.wishIds.toSorted()).toEqual(ids.toSorted());
  const [owned, missing] = [await checklist(who, id, "owned"), await checklist(who, id, "missing")];
  expect(owned).toEqual({ ...now, total: 1, items: now.items.slice(0, 1) });
  expect(missing).toEqual({ ...now, total: 3, items: now.items.slice(1) });
  expect(await checklist(who, id, "all", 2)).toEqual({ ...now, page: 2, items: [] });
});

test("the cards are in pages of 60, in the order of the list", async () => {
  const who = await newPerson();
  const { rows } = await sql<{ p: string }>`
    SELECT printing_id::text AS p FROM catalog.printing WHERE EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE v.printing_id = printing.printing_id) ORDER BY md5(printing_id::text) LIMIT 75`.execute(db);
  const cards = rows.map(({ p }) => p);
  const { data } = done(await customSets.create(who, call({ name: "Long", description: "", cards })));
  const both = [await checklist(who, data.customSetId), await checklist(who, data.customSetId, "all", 2)];
  expect(both.map(({ items, pages, total }) => [items.length, pages, total])).toEqual([[60, 2, 75], [15, 2, 75]]);
  expect(both.flatMap(({ items }) => items.map(({ printing }) => printing.printingId))).toEqual(cards);
  expect((await draft(who, completing(data.customSetId))).cards.map(({ printingId }) => printingId)).toEqual(cards);
  expect(done(await customSets.missing(who, { customSetId: data.customSetId })).data.cards).toHaveLength(75);
});

test("the places are the same in the list of the collections, in a collection and in the page of the set", async () => {
  const who = await newPerson();
  const list = [await magic(4), await pokemon(2), await magic(1), await magic(2), await pokemon(1)];
  const { id } = await create(who, "Mine", list);
  const collectionId = await make(who, "Chosen", completing(id));
  const holdings = [];
  for (const card of [await magic(2), await magic(4), await magic(1, "foil")]) holdings.push(await own(who, card.variantId));
  const free = await one(who, id);
  expect(free).toMatchObject({ cards: 5, owned: 3, collections: [{ have: 0 }] });
  await put(who, collectionId, ...holdings);
  const inCollection = done(await collections.one(who, { collectionId })).data.goal!.whole;
  const { progress } = done(await collections.list(who, {})).data.collections[0]!;
  const { cards, owned, collections: [chosen] } = await one(who, id);
  const { customSets: [row] } = done(await customSets.list(who, {})).data;
  const { counts } = await checklist(who, id);
  expect([inCollection, progress]).toEqual([{ have: 3, places: 5, unknown: 0 }, { have: 3, places: 5, unknown: 0 }]);
  expect([[owned, cards], [chosen!.have, cards], [row!.owned, row!.cards], [counts.owned, counts.all]]).toEqual([[3, 5], [3, 5], [3, 5], [3, 5]]);
  // The second version of a card goes after the last place and moves no other card
  expect(await cardsOf(who, collectionId)).toBe("4 ?2 1 2 ?1");
  await put(who, collectionId, await own(who, (await magic(1)).variantId));
  expect(await cardsOf(who, collectionId)).toBe("4 ?2 1 2 ?1 1");
  expect(await one(who, id)).toMatchObject({ owned: 3, collections: [{ have: 3 }] });
});

test("the window starts from a set, or from a collection in the order of its page", async () => {
  const who = await newPerson();
  const { id } = await create(who, "Mine", [await magic(4), await pokemon(2), await magic(1)], "Words");
  await create(who, "Another", [await magic(1)]);
  const mine = await draft(who, completing(id));
  expect(mine).toMatchObject({ name: "Mine", description: "Words", leftOut: 0, otherNames: ["Another"], cards: [{ number: "4", lowest: "4.00" }, { lowest: "52.00" }, { number: "1", lowest: "1.00" }] });

  // Two versions of a card are one place
  const holdings: string[] = [];
  for (const card of [await magic(4), await magic(1), await magic(1, "foil"), await magic(3)]) holdings.push(await own(who, card.variantId, 3));
  const from = async (collectionId: string) => draft(who, { kind: "collection", collectionId });
  const free = await make(who, "Free");
  expect(await from(free)).toEqual({ name: "", description: "", cards: [], leftOut: 0, otherNames: ["Mine", "Another"] });
  await put(who, free, ...holdings);
  expect(numbers((await from(free)).cards)).toBe("4 1 3");
  const [first, last] = [{ page: 1, pocket: 1 }, { page: 1, pocket: 4 }];
  done(await collections.moveCard(who, call({ collectionId: free, card: (await magic(3)).variantId, from: last, to: first, other: (await magic(4)).variantId })));
  expect(numbers((await from(free)).cards)).toBe("3 1 4");
  const expansion = await make(who, "Expansion", { kind: "set", setId: (await magic(1)).setId });
  await put(who, expansion, ...holdings);
  expect(numbers((await from(expansion)).cards)).toBe("1 3 4");
  const custom = await make(who, "Custom", completing(id));
  await put(who, custom, holdings[2]!, holdings[1]!, holdings[0]!);
  expect(numbers((await from(custom)).cards)).toBe("4 1");
});

// ---------- writings ----------

describe("a new set", () => {
  test("has a name of its own, and only cards that somebody can own", async () => {
    const who = await newPerson();
    await create(who, "Dragons", [await magic(1)]);
    const start = await tablesOf(who);
    const cards = printings([await magic(2)]);
    const { rows: [versionless] } = await sql<{ p: string }>`SELECT printing_id::text AS p FROM catalog.printing WHERE collector_number = 'MRD-999'`.execute(db);
    const refusals: [Partial<z.input<typeof contracts.create.input>>, string][] = [
      [{ name: "DRAGONS" }, "nameTaken"], [{ cards: [...cards, "999999999"] }, "notFound"], [{ cards: [...cards, versionless!.p] }, "notFound"],
    ];
    for (const [input, code] of refusals) expect(await customSets.create(who, call({ name: "New", description: "", cards, ...input }))).toEqual(refused(code));
    for (const wrong of [[], [cards[0]!, cards[0]!]]) expect(await customSets.create(who, call({ name: "New", description: "", cards: wrong }))).toMatchObject({ error: { code: "invalidInput" } });
    expect(await tablesOf(who)).toEqual(start);
    // The name of somebody else is free
    expect(await customSets.create(await newPerson(), call({ name: "Dragons", description: "", cards }))).toMatchObject({ ok: true });
  });

  test("goes away with the undo, but not while a collection completes it or a later change is there", async () => {
    const who = await newPerson();
    const start = await tablesOf(who);
    const made = await create(who, "Dragons", [await magic(1)]);
    const collectionId = await make(who, "Lair", completing(made.id));
    expect(await refusedBack(who, made)).toEqual(no("superseded", [{ collectionId, name: "Lair" }]));
    done(await collections.remove(who, call({ collectionId })));
    const renamed = await change(who, made.id, { name: "Wyverns" });
    expect(await refusedBack(who, made)).toEqual(no("superseded"));
    expect(await back(who, renamed)).toEqual([]);
    expect(await back(who, made)).toEqual([]);
    expectBack(await tablesOf(who), start);

    const gone = await create(who, "Gone", [await magic(1)]);
    const removed = done(await customSets.remove(who, call({ customSetId: gone.id })));
    expect(await refusedBack(who, gone)).toEqual(no("missing"));
    expect(await back(who, removed)).toEqual([]);
    expect(await back(who, gone)).toEqual([]);
    expectBack(await tablesOf(who), start);
  });
});

describe("a change", () => {
  test("of nothing is not a change, and one of the texts touches no collection", async () => {
    const who = await completePerson();
    const { CustomSetId: [id] } = await thingsOf(who);
    const start = await tablesOf(who);
    expect(await update(who, id, {})).toEqual({ ok: true, data: { copies: 0, collections: 0 }, changeId: null });
    expect(await tablesOf(who)).toEqual(start);
    const renamed = await change(who, id, { name: "Renamed", description: "" });
    expect(renamed.data).toEqual({ copies: 0, collections: 0 });
    const now = await tablesOf(who);
    for (const table of ["collection", "collection_item", "binder_pocket", "custom_set_card", "holding"]) expect(now[table]).toEqual(start[table]);
    expect(await one(who, id)).toMatchObject({ name: "Renamed", description: "" });
    expect(await back(who, renamed)).toEqual([]);
    expectBack(await tablesOf(who), start);
  });

  test("refuses a name that is taken, a card that does not exist and one without versions, and writes nothing", async () => {
    const who = await completePerson();
    const { CustomSetId: [id] } = await thingsOf(who);
    await create(who, "Another", [await magic(1)]);
    const start = await tablesOf(who);
    const now = (await draft(who, completing(id))).cards.map(({ printingId }) => printingId);
    const { rows: [versionless] } = await sql<{ p: string }>`SELECT printing_id::text AS p FROM catalog.printing WHERE collector_number = 'MRD-999'`.execute(db);
    expect(await update(who, id, { name: " another " })).toEqual(refused("nameTaken"));
    for (const wrong of ["999999999", versionless!.p]) expect(await update(who, id, { name: "New", cards: [...now, wrong] })).toEqual(refused("notFound"));
    expect(await tablesOf(who)).toEqual(start);
    // Its own name in capitals is free
    expect((await change(who, id, { name: "BLUE LIST" })).changeId).not.toBeNull();
  });

  test("asks before copies leave their collections, and says which ones", async () => {
    const who = await newPerson();
    const list = [await magic(1), await magic(2), await pokemon(1)];
    const { id } = await create(who, "Mine", list);
    const [b, a] = [await make(who, "b", completing(id)), await make(who, "A", completing(id))];
    const [one1, foil, two] = [await own(who, list[0]!.variantId, 3), await own(who, (await magic(1, "foil")).variantId), await own(who, list[1]!.variantId)];
    await put(who, b, [one1, 2], two);
    await put(who, a, one1, foil);
    const start = await tablesOf(who);
    const cards = printings(list.slice(1));
    const row = (holdingId: string, copies: number) => expect.objectContaining({ holdingId, copies, printing: expect.objectContaining({ code: "MM 1" }) });
    const question = refused("cardsDoNotFit", {
      copies: 4, collections: [{ collectionId: a, name: "A", copies: 2, rows: [row(one1, 1), row(foil, 1)] }, { collectionId: b, name: "b", copies: 2, rows: [row(one1, 2)] }] });
    for (const leaving of [undefined, 3]) expect(await update(who, id, { name: "Not yet", cards, leaving })).toEqual(question);
    expect(await tablesOf(who)).toEqual(start);
    const changed = await change(who, id, { cards, leaving: 4 });
    expect(changed.data).toEqual({ copies: 4, collections: 2 });
    expect([await cardsOf(who, a), await cardsOf(who, b)]).toEqual(["?2 ?1", "2 ?1"]);
    expect(await back(who, changed)).toEqual([]);
    expectBack(await tablesOf(who), start);
    // When another window has taken them out there is nothing to ask any more
    await takeAllOut(who, a, one1, foil);
    await takeAllOut(who, b, one1);
    expect((await change(who, id, { cards, leaving: 4 })).data).toEqual({ copies: 0, collections: 2 });
  });

  test("of the order moves no copy and no pocket, and the pages follow it", async () => {
    const who = await newPerson();
    const list = [await magic(4), await pokemon(2), await magic(1), await magic(2)];
    const { id } = await create(who, "Mine", list);
    const collectionId = await make(who, "Full", completing(id));
    for (const card of [list[2]!, list[0]!, list[3]!, list[1]!]) await put(who, collectionId, await own(who, card.variantId));
    const start = await tablesOf(who);
    expect(await cardsOf(who, collectionId)).toBe("4 2 1 2");
    const changed = await change(who, id, { cards: printings(list.toReversed()) });
    expect(changed.data).toEqual({ copies: 0, collections: 1 });
    expect(await cardsOf(who, collectionId)).toBe("2 1 2 4");
    const now = await tablesOf(who);
    for (const table of ["collection_item", "binder_pocket", "holding"]) expect(now[table]).toEqual(start[table]);
    expect(await back(who, changed)).toEqual([]);
    expectBack(await tablesOf(who), start);
  });
});

describe("the undo of a change", () => {
  test("is refused until the later ones are taken back, and when the set is gone", async () => {
    const who = await newPerson();
    const { id } = await create(who, "One", [await magic(1), await magic(2)]);
    const start = await tablesOf(who);
    const [first, second] = [await change(who, id, { cards: printings([await magic(2)]) }), await change(who, id, { name: "Two" })];
    expect(await refusedBack(who, first)).toEqual(no("superseded"));
    const removed = done(await customSets.remove(who, call({ customSetId: id })));
    for (const one of [first, second]) expect(await refusedBack(who, one)).toEqual(no("missing"));
    for (const one of [removed, second, first]) expect(await back(who, one)).toEqual([]);
    expectBack(await tablesOf(who), start);
  });

  test("gives the old name back with a number when it is taken, and says it once", async () => {
    const who = await newPerson();
    const { id } = await create(who, "Dragons", [await magic(1), await magic(2)]);
    const [list, name] = [await change(who, id, { cards: printings([await magic(2)]) }), await change(who, id, { name: "Wyverns" })];
    await create(who, "dragons", [await magic(1)]);
    expect(await back(who, name)).toEqual([{ kind: "renamed", name: "Dragons (2)" }]);
    expect(await back(who, list)).toEqual([]);
    expect(await one(who, id)).toMatchObject({ name: "Dragons (2)", cards: 2 });
  });

  test("says what is used elsewhere, what goes back to the free copies, what waits, and that a collection is gone", async () => {
    const who = await newPerson();
    const list = [await magic(1), await magic(2)];
    const { id } = await create(who, "Mine", list);
    const [chosen, other] = [await make(who, "Chosen", completing(id)), await make(who, "Other")];
    const [first, second, beast] = [await own(who, list[0]!.variantId, 2), await own(who, list[1]!.variantId), await own(who, (await pokemon(1)).variantId)];
    await put(who, chosen, [first, 2], second);
    const takes = { kind: "customSet", customSet: { customSetId: id, name: "Mine", games: ["magic"] } };

    const changed = await change(who, id, { cards: printings([list[1]!, await pokemon(1)]), leaving: 2 });
    await put(who, other, first);
    await put(who, chosen, beast);
    // The set in the sentence is the one that is back
    expect(await back(who, changed)).toEqual([{ kind: "copiesLeftOut", copies: 1, because: "used", takes: null }, { kind: "copiesSentBack", copies: 1, takes }]);
    expect(await cardsOf(who, chosen)).toBe("1 2");

    const again = await change(who, id, { cards: printings([list[1]!]), leaving: 1 });
    const { setId } = await pokemon(1);
    done(await collections.update(who, call({ collectionId: chosen, completes: { kind: "set", setId }, leaving: 1 })));
    expect(await back(who, again)).toEqual([{ kind: "copiesLeftOut", copies: 1, because: "notAccepted", takes: { kind: "set", set: expect.objectContaining({ setId }) } }]);

    const lair = await make(who, "Lair", completing(id));
    await put(who, lair, second);
    const last = await change(who, id, { cards: printings([list[0]!]), leaving: 1 });
    done(await collections.remove(who, call({ collectionId: lair })));
    expect(await back(who, last)).toEqual([{ kind: "collectionMissing" }]);
  });

  test("a change of the set and one of its collection, in any order, never leave a copy outside the list", async () => {
    for (const order of [[0, 1], [1, 0]]) {
      const who = await newPerson();
      const list = [await magic(1), await magic(2)];
      const { id } = await create(who, "Mine", list);
      const collectionId = await make(who, "Chosen", completing(id));
      const holdings = [await own(who, list[0]!.variantId), await own(who, list[1]!.variantId)];
      await put(who, collectionId, ...holdings);
      const start = await tablesOf(who);
      const out = await takeAllOut(who, collectionId, holdings[0]!);
      const changes = [out, await change(who, id, { cards: printings([list[1]!]) })];
      for (const i of order) {
        await back(who, changes[i]!);
        const { rows } = await sql`SELECT 1 FROM portfolio.collection_item JOIN portfolio.holding USING (holding_id) JOIN catalog.printing_variant v USING (variant_id)
          WHERE collection_id = ${collectionId} AND NOT EXISTS (SELECT 1 FROM portfolio.custom_set_card l WHERE l.custom_set_id = ${id} AND l.printing_id = v.printing_id)`.execute(db);
        expect(rows).toEqual([]);
      }
      expectBack(await tablesOf(who), start);
    }
  });
});

describe("a set that is deleted", () => {
  test("leaves the cards of its collections in its order, and comes back with its id, its moment and its collections", async () => {
    const who = await newPerson();
    const list = [await magic(4), await pokemon(2), await magic(1), await magic(2)];
    const { id } = await create(who, "Mine", list, "Words");
    const [z, a] = [await make(who, "Zeta", completing(id)), await make(who, "alpha", completing(id))];
    for (const card of [await magic(2), await magic(1, "foil"), await magic(1), await magic(4)]) await put(who, z, await own(who, card.variantId));
    const [start, seen, page] = [await tablesOf(who), await cardsOf(who, z, { missing: false }), await one(who, id)];
    expect(seen).toBe("4 1 2 1");
    const removed = done(await customSets.remove(who, call({ customSetId: id })));
    expect(removed.data).toEqual({ collections: ["alpha", "Zeta"] });
    expect(await pages(who, z)).toMatchObject({ order: "hand", cards: seen });
    expect(done(await collections.one(who, { collectionId: a })).data).toMatchObject({ takes: { kind: "all" }, goal: null });
    expect(await customSets.one(who, { customSetId: id })).toEqual(refused("notFound"));
    expect(await back(who, removed)).toEqual([]);
    expectBack(await tablesOf(who), start);
    expect(await one(who, id)).toEqual(page);
  });

  test("takes the first free name, and only the collections without another choice", async () => {
    const who = await newPerson();
    const list = [await magic(1), await magic(2)];
    const { id } = await create(who, "Mine", list);
    const [first, second, third] = [await make(who, "First", completing(id)), await make(who, "Second", completing(id)), await make(who, "Third", completing(id))];
    await put(who, third, await own(who, list[1]!.variantId));
    const removed = done(await customSets.remove(who, call({ customSetId: id })));
    await put(who, first, await own(who, (await pokemon(1)).variantId));
    done(await collections.update(who, call({ collectionId: second, completes: { kind: "set", setId: list[0]!.setId } })));
    await create(who, "MINE", list);
    expect(await back(who, removed)).toEqual([{ kind: "renamed", name: "Mine (2)" }, { kind: "collectionsLeftOut", names: ["First", "Second"] }]);
    expect((await one(who, id)).collections).toEqual([{ collectionId: third, name: "Third", hue: 10, have: 1 }]);
    const { customSets: sets } = done(await customSets.list(who, {})).data;
    expect(sets.map(({ name }) => name)).toEqual(["Mine (2)", "MINE"]);
  });
});

describe("the missing cards on the wishlist", () => {
  const wished = async (who: Viewer) => done(await wishes.list(who, {})).data.items;

  test("go there once, in the order of the list, for the only collection that completes the set", async () => {
    const who = await newPerson();
    const list = [await magic(3), await pokemon(1), await magic(1), await magic(2)];
    const { id } = await create(who, "Mine", list);
    await own(who, (await magic(1, "foil")).variantId);
    done(await wishes.add(who, call({ printingId: (await pokemon(1)).printingId })));
    const collectionId = await make(who, "Chosen", completing(id));
    const start = await tablesOf(who);
    expect((await checklist(who, id)).counts.toWish).toBe(2);
    const added = done(await customSets.wishMissing(who, call({ customSetId: id })));
    expect(added.data).toEqual({ added: 2 });
    const { rows } = await sql<{ p: string; k: string | null; v: string | null }>`
      SELECT printing_id::text AS p, collection_id::text AS k, variant_id::text AS v FROM portfolio.wishlist_item WHERE user_id = ${who.userId} ORDER BY added_at DESC`.execute(db);
    expect(rows.slice(0, 2)).toEqual([list[0]!, list[3]!].map(({ printingId }) => ({ p: printingId, k: collectionId, v: null })));
    expect((await checklist(who, id)).counts.toWish).toBe(0);
    expect(done(await customSets.wishMissing(who, call({ customSetId: id })))).toEqual({ ok: true, data: { added: 0 }, changeId: null });
    expect(await back(who, added)).toEqual([]);
    expectBack(await tablesOf(who), start);

    // With two collections nobody knows for which one it is
    await make(who, "Another", completing(id));
    done(await customSets.wishMissing(who, call({ customSetId: id })));
    const { rows: [without] } = await sql<{ n: number }>`SELECT count(*)::int AS n FROM portfolio.wishlist_item WHERE user_id = ${who.userId} AND collection_id IS NULL`.execute(db);
    expect(without!.n).toBe(3);
  });

  test("leave it together, without the ones that are not there any more", async () => {
    const who = await newPerson();
    const { id } = await create(who, "Mine", [await magic(1), await magic(2)]);
    const added = done(await customSets.wishMissing(who, call({ customSetId: id })));
    const { variantId, printingId } = await magic(1);
    const got = (await wished(who)).find(({ printing }) => printing.printingId === printingId)!;
    done(await copies.add(who, call({ variantId, lang: "en", condition: "NM", quantity: 1, kind: "pack", wishId: got.wishId })));
    expect(await back(who, added)).toEqual([]);
    expect(await wished(who)).toEqual([]);
    expect(await one(who, id)).toMatchObject({ owned: 1 });

    const again = done(await customSets.wishMissing(who, call({ customSetId: id })));
    expect(again.data).toEqual({ added: 1 });
    done(await wishes.remove(who, call({ wishIds: (await wished(who)).map(({ wishId }) => wishId) })));
    expect(await refusedBack(who, again)).toEqual(no("missing"));
  });
});

test("the panel and the page of a set count the same, for everybody", async () => {
  for (const who of [mario, anna]) {
    for (const row of done(await customSets.list(who, {})).data.customSets) {
      const [{ counts }, page] = [await checklist(who, row.customSetId), await one(who, row.customSetId)];
      expect([row.cards, row.owned]).toEqual([counts.all, counts.owned]);
      expect([page.cards, page.owned]).toEqual([counts.all, counts.owned]);
      expect(done(await customSets.missing(who, { customSetId: row.customSetId })).data.cards).toHaveLength(counts.missing);
      expect(page.cost.priced + page.cost.unpriced).toBe(counts.missing);
    }
  }
});
