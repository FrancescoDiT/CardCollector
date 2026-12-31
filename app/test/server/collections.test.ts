// The collections: what they take, the lists where one is chosen, and the refusals and the undo of each change (WU-47). The pages are in binder.test.ts, and many
// changes one after the other in moves.test.ts.
import { beforeAll, describe, expect, test, vi } from "vitest";
import { undo } from "@/server/changes/changes.ts";
import * as collections from "@/server/collections/collections.ts";
import { takenBy } from "@/server/collections/choose.ts";
import { askCollection } from "@/server/collections/limits.ts";
import { db, sql } from "@/server/db.ts";
import * as places from "@/server/places/places.ts";
import type { Viewer } from "@/server/session.ts";
import { takes } from "@/server/sql/takes.ts";
import type { Version } from "./cards.ts";
import { cardsOf, customSet, make, pages, put, takeAllOut, twoExpansions } from "./collections.help.ts";
import { thingsOf } from "./every.ts";
import { anna, call, done, mario, newPerson, own, person, refused } from "./help.ts";
import { completePerson, expectBack, tablesOf } from "./tables.ts";

let magic: (n: number, words?: string) => Promise<Version>, pokemon: (n: number) => Promise<Version>;
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});

const one = async (who: Viewer, collectionId: string, game: "yugioh" | "pokemon" | "magic" | null = null) => done(await collections.one(who, { collectionId, game })).data;
const back = async (who: Viewer, changeId: string | null) => done(await undo(who, call({ changeId: changeId! }))).data.notes;
const GAMES = [null, "yugioh", "pokemon", "magic"] as const;

// ---------- readings ----------

test("`takes` says the same as the database, for 600 pairs of card and collection", async () => {
  const { who, holdings } = await person(150);
  const { rows: cards } = await sql<{ id: string; set: string }>`
    SELECT DISTINCT printing_id::text AS id, set_id::text AS set FROM portfolio.holding JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing USING (printing_id)
     WHERE user_id = ${who.userId}`.execute(db);
  const list = await customSet(who, "Half", cards.filter((_, i) => i % 2 === 0).map(({ id }) => id));
  await make(who, "all");
  await make(who, "magic", { kind: "game", game: "magic" });
  await make(who, "set", { kind: "set", setId: cards[0]!.set });
  await make(who, "custom", { kind: "customSet", customSetId: list });
  const { rows: pairs } = await sql<{ k: string; h: string; fits: boolean }>`
    SELECT k.collection_id::text AS k, h.holding_id::text AS h, ${takes("k", "p")} AS fits
      FROM portfolio.collection k, portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
     WHERE k.user_id = ${who.userId} AND h.user_id = ${who.userId}`.execute(db);
  expect(pairs).toHaveLength(4 * holdings.length);
  expect(pairs.length).toBeGreaterThanOrEqual(600);
  expect(new Set(pairs.map(({ fits }) => fits)).size).toBe(2);
  await db.transaction().execute(async (trx) => {
    for (const { k, h, fits } of pairs) {
      await sql`SAVEPOINT one`.execute(trx);
      const insert = sql`INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity) VALUES (${k}, ${h}, 1)`.execute(trx);
      const answer = await insert.then(() => null, (error: { constraint: string }) => error.constraint);
      await sql`ROLLBACK TO SAVEPOINT one`.execute(trx);
      expect(answer, `${k} ${h}`).toBe(fits ? null : "collection_content_ck");
    }
  });
});

test("the list, the page of each collection and the pool have the same numbers, in every game", async () => {
  for (const who of [mario, anna]) {
    for (const game of GAMES) {
      const { collections: covers, all } = done(await collections.list(who, { game })).data;
      expect(all).toBe(4);
      const pages = await Promise.all((await thingsOf(who)).CollectionId.map((id) => one(who, id, game)));
      // Those that cannot hold a card of the game are not in the list
      expect(covers.map(({ collectionId }) => collectionId)).toEqual(pages.filter(({ fits }) => fits).map(({ collectionId }) => collectionId));
      for (const { top, progress, ...cover } of covers) {
        const page = pages.find(({ collectionId }) => collectionId === cover.collectionId)!;
        expect(page).toMatchObject(cover);
        expect(page.goal?.progress ?? null).toEqual(progress);
        expect(top.length).toBe(Math.min(3, page.cards));
      }
      // Inside and free are all the owned ones
      const { games, inside } = done(await collections.pool(who, { game })).data;
      const { free } = done(await collections.offer(who, { collectionId: covers[0]!.collectionId, game })).data;
      const mine = games.filter((of) => game === null || of.game === game);
      const { rows: [owned] } = await sql<{ all: number; free: number }>`
        SELECT sum(quantity)::int AS "all", sum(quantity - allocated)::int AS free FROM portfolio.holding JOIN catalog.printing_variant USING (variant_id)
          JOIN catalog.printing USING (printing_id) JOIN catalog.game g USING (game_id) WHERE user_id = ${who.userId} AND (${game}::text IS NULL OR g.code = ${game})`.execute(db);
      expect(mine.reduce((sum, { owned }) => sum + owned, 0)).toBe(owned!.all);
      expect(mine.reduce((sum, { assigned }) => sum + assigned, 0)).toBe(owned!.all - owned!.free);
      expect(covers.reduce((sum, { copies }) => sum + copies, 0)).toBe(owned!.all - owned!.free);
      expect(inside.priced + inside.unpriced).toBe(owned!.all - owned!.free);
      if (game === null) expect([covers[0]!.takes.kind, free]).toEqual(["all", owned!.free]);
    }
  }
});

test("a cover has the three most precious cards, each picture once", async () => {
  const who = await newPerson();
  const id = await make(who, "Cover");
  for (const [n, words] of [[1, "normal"], [30, "foil"], [30, "normal"], [29, "foil"], [2, "normal"]] as const) await put(who, id, await own(who, (await magic(n, words)).variantId));
  const { collections: [cover] } = done(await collections.list(who, {})).data;
  expect(cover!.top.map(({ number }) => number)).toEqual(["30", "29", "2"]);
  expect(cover).toMatchObject({ copies: 5, progress: null, hue: 10, takes: { kind: "all" } });
});

test("the free copies in pages are the same as in one plain sort", async () => {
  const { who } = await person(150); // two free copies of each, that came in one after the other
  const id = await make(who, "Everything");
  const { rows } = await sql<{ h: string; name: number; expansion: string }>`
    SELECT h.holding_id::text AS h, row_number() OVER (ORDER BY s.order_en, h.variant_id)::int AS name, catalog.sort_key(e.name) AS expansion
      FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing_search s USING (printing_id)
           JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set e USING (set_id)
     WHERE h.user_id = ${who.userId}`.execute(db);
  const facts = new Map(rows.map((row) => [row.h, row]));
  for (const order of ["value", "name", "recent", "number"] as const) {
    const answers = [];
    for (const page of [1, 2, 3]) answers.push(done(await collections.offer(who, { collectionId: id, order, page })).data);
    for (const answer of answers) expect(answer).toMatchObject({ order, pages: 3, total: 150, free: 300, owned: true });
    const items = answers.flatMap(({ items }) => items.map(({ holdingId, price }) => ({ ...facts.get(holdingId)!, price: Number(price ?? -1) })));
    expect([items.length, new Set(items.map(({ h }) => h)).size]).toEqual([150, 150]);
    type Item = (typeof items)[number];
    const plain = {
      value: (a: Item, b: Item) => b.price - a.price || a.name - b.name, name: (a: Item, b: Item) => a.name - b.name, recent: (a: Item, b: Item) => Number(b.h) - Number(a.h),
      number: (a: Item, b: Item) => (a.expansion < b.expansion ? -1 : a.expansion > b.expansion ? 1 : 0),
    }[order];
    expect(items).toEqual(items.toSorted(plain));
  }
  expect(done(await collections.offer(who, { collectionId: id, page: 9 })).data).toMatchObject({ items: [], page: 9, pages: 3, total: 150, free: 300, owned: true, order: "value" });
  expect(done(await collections.offer(who, { collectionId: id, search: "wizard", game: "pokemon" })).data).toMatchObject({ items: [], pages: 1, total: 0, owned: true });
});

test("the free copies for a set follow its places, and say where they are", async () => {
  const who = await newPerson();
  const { data: { place } } = done(await places.create(who, call({ name: "Box", kind: "box" })));
  const { setId } = await magic(1);
  const id = await make(who, "Set", { kind: "set", setId });
  expect(done(await collections.offer(who, { collectionId: id })).data).toMatchObject({ order: "number", total: 0, free: 0, owned: false });
  const [ten, two, foil] = [await own(who, (await magic(10)).variantId, 3), await own(who, (await magic(2)).variantId), await own(who, (await magic(2, "foil")).variantId)];
  await own(who, (await pokemon(1)).variantId);
  done(await places.putAway(who, call({ holdingIds: [ten], placeId: place.placeId, note: "row 2" })));
  await put(who, id, two);
  const { items, ...rest } = done(await collections.offer(who, { collectionId: id })).data;
  expect(rest).toEqual({ page: 1, pages: 1, total: 2, order: "number", free: 4, owned: true });
  expect(items).toMatchObject([{ holdingId: foil, free: 1, place: null, note: null }, { holdingId: ten, free: 3, place: "Box", note: "row 2" }]);
  await put(who, id, [ten, 3], foil);
  expect(done(await collections.offer(who, { collectionId: id })).data).toMatchObject({ total: 0, free: 0, owned: true });
});

test("the collections for a card, and for some chosen copies", async () => {
  const who = await newPerson();
  const [one, two] = [await magic(1), await pokemon(1)];
  const ids = {
    z: await make(who, "zeta"), magic: await make(who, "Magic", { kind: "game", game: "magic" }), pokemon: await make(who, "beasts", { kind: "game", game: "pokemon" }),
    set: await make(who, "Alpha", { kind: "set", setId: one.setId }), custom: await make(who, "mine", { kind: "customSet", customSetId: await customSet(who, "Mine", [two.printingId]) }),
  };
  const idsOf = (list: { collectionId: string }[]) => list.map(({ collectionId }) => collectionId);
  expect(idsOf(done(await collections.names(who, {})).data.collections)).toEqual([ids.set, ids.pokemon, ids.magic, ids.custom, ids.z]);
  const taking = async (printingId: string) => done(await collections.takingCard(who, { printingId })).data;
  expect(await taking(one.printingId)).toMatchObject({
    all: 5, collections: [{ name: "Alpha", takes: { kind: "set", set: { setId: one.setId } } }, { name: "Magic", takes: { kind: "game", game: "magic" } }, { name: "zeta" }] });
  expect(await takenBy(who, who, two.printingId)).toEqual([ids.pokemon, ids.custom, ids.z].map((collectionId, i) => ({ collectionId, name: ["beasts", "mine", "zeta"][i], hue: 10 })));
  expect(idsOf((await taking(two.printingId)).collections)).toEqual([ids.pokemon, ids.custom, ids.z]);
  expect(await collections.takingCard(who, { printingId: "999999999" })).toEqual(refused("notFound"));

  const [a, b, c] = [await own(who, one.variantId, 3), await own(who, (await magic(2)).variantId, 2), await own(who, two.variantId, 1)];
  await put(who, ids.z, [a, 1], c);
  const copies = done(await collections.takingCopies(who, { holdingIds: [a, b, c, a] })).data.collections;
  expect(copies.map(({ collectionId, takesCards, oneOfEach, everyFree }) => [collectionId, takesCards, oneOfEach, everyFree])).toEqual([
    [ids.set, 2, 2, 4], [ids.pokemon, 1, 0, 0], [ids.magic, 2, 2, 4], [ids.custom, 1, 0, 0], [ids.z, 3, 2, 4]]);

  // For what the database does not check by itself, like a wish
  expect(await askCollection(db, who, ids.set, one.printingId)).toEqual({ refusal: null });
  expect(await askCollection(db, who, ids.set, two.printingId)).toEqual({ refusal: { collectionId: ids.set, name: "Alpha", limit: "set" } });
  expect(await askCollection(db, anna, ids.set, two.printingId)).toBeNull();
  expect(await askCollection(db, who, ids.set, "999999999")).toBeNull();
});

test("the sets to complete: custom ones in the order they were made, then the released expansions, the newest first", async () => {
  const who = await newPerson();
  const cards = [(await magic(1)).printingId, (await pokemon(1)).printingId];
  const [second, first] = [await customSet(who, "Zeta", cards), await customSet(who, "alpha many", cards.slice(1))];
  const all = done(await collections.setsToComplete(who, {})).data;
  expect(all.customSets).toEqual([{ customSetId: second, name: "Zeta", games: ["pokemon", "magic"], cards: 2 }, { customSetId: first, name: "alpha many", games: ["pokemon"], cards: 1 }]);
  expect(all.expansions.map(({ game }) => game)).toEqual(["yugioh", "pokemon", "magic"]);
  for (const { sets } of all.expansions) {
    const days = sets.items.map(({ releasedOn }) => releasedOn);
    expect(days).toEqual(days.toSorted().reverse());
    expect(sets.total).toBe(sets.items.length);
  }
  // What is not out yet cannot be completed
  expect(JSON.stringify(all.expansions)).not.toContain("Tomorrow");
  const found = done(await collections.setsToComplete(who, { search: "many" })).data;
  expect(found.customSets.map(({ name }) => name)).toEqual(["alpha many"]);
  expect(found.expansions).toMatchObject([{ game: "magic", sets: { items: [{ name: { text: "Many cards" }, places: 30 }], page: 1, pages: 1, total: 1 } }]);
  expect(done(await collections.setsToComplete(who, { game: "pokemon", search: "pp" })).data).toMatchObject({ customSets: [], expansions: [{ game: "pokemon", sets: { items: [{ places: 12 }] } }] });
  expect(done(await collections.setsToComplete(who, { page: 2 })).data).toMatchObject({ customSets: [], expansions: [{ sets: { items: [], page: 2 } }, {}, {}] });
  // As many places as in the page of a collection that completes it: the unknown cards count too
  const speed = done(await collections.setsToComplete(who, { search: "sgx3" })).data.expansions[0]!.sets.items[0]!;
  expect(speed.places).toBe((await one(who, await make(who, "Speed", { kind: "set", setId: speed.setId }))).goal!.whole.places);
});

// ---------- writings ----------

describe("a collection", () => {
  test("has a name that no other one of the person has", async () => {
    const who = await newPerson();
    const id = await make(who, "Dragons");
    const another = await make(who, "Wizards");
    const input = { description: "", hue: 5, takes: { kind: "all" as const } };
    expect(await collections.create(who, call({ ...input, name: "dragons" }))).toEqual(refused("nameTaken"));
    expect(await collections.update(who, call({ collectionId: another, name: "DRAGONS" }))).toEqual(refused("nameTaken"));
    expect(await collections.create(anna, call({ ...input, name: "Dragons" }))).toMatchObject({ ok: true });
    done(await collections.update(who, call({ collectionId: id, name: "DRAGONS" }))); // its own one in capitals
    expect(await one(who, id)).toMatchObject({ name: "DRAGONS", hue: 10, description: "", takes: { kind: "all" }, place: null, goal: null });
    expect(await collections.create(who, call({ ...input, name: "New", takes: { kind: "set", setId: "999999999" } }))).toEqual(refused("notFound"));
  });

  test("keeps what is not sent, and a change of nothing is not a change", async () => {
    const who = await completePerson();
    const { CollectionId: [id], PlaceId: [box] } = await thingsOf(who);
    const before = await one(who, id);
    const same = { collectionId: id, name: before.name, description: before.description, hue: before.hue, placeId: before.place!.placeId, completes: null };
    expect(done(await collections.update(who, call(same)))).toMatchObject({ data: { copies: 0 }, changeId: null });
    expect(done(await collections.update(who, call({ collectionId: id })))).toMatchObject({ changeId: null });
    done(await collections.update(who, call({ collectionId: id, placeId: box })));
    expect(await one(who, id)).toEqual({ ...before, place: { placeId: box, name: "Blue box", kind: "box" } });
    done(await collections.update(who, call({ collectionId: id, placeId: null, description: "" })));
    expect(await one(who, id)).toEqual({ ...before, place: null, description: "" });
  });

  test("asks before a set sends copies away, and says which ones", async () => {
    const who = await completePerson();
    const { CollectionId: [id], CustomSetId: [customSetId] } = await thingsOf(who);
    const [first, start] = [await one(who, id), await tablesOf(who)];
    const completes = { kind: "customSet" as const, customSetId };
    // The window shows it while the person chooses, and nothing is written
    expect(done(await collections.preview(who, { collectionId: id, completes })).data).toMatchObject({ copies: 2, leaving: 1, top: [{ number: "LOB-005" }, { number: "115" }] });
    const row = expect.objectContaining({ copies: 1, lang: "en", condition: "EX", printing: expect.objectContaining({ number: "H01" }) });
    const question = { copies: 1, collections: [{ collectionId: id, name: "Blue favourites", copies: 1, rows: [row] }] };
    for (const leaving of [undefined, 2]) expect(await collections.update(who, call({ collectionId: id, name: "Not yet", completes, leaving }))).toEqual(refused("cardsDoNotFit", question));
    expect(await tablesOf(who)).toEqual(start);
    const { data, changeId } = done(await collections.update(who, call({ collectionId: id, completes, leaving: 1 })));
    expect(data).toEqual({ copies: 1 });
    expect(await one(who, id)).toMatchObject({ copies: 2, takes: { kind: "customSet", customSet: { customSetId } }, goal: { progress: { have: 2, places: 4 } } });
    // Two games again, without a limit
    expect(await back(who, changeId)).toEqual([]);
    expectBack(await tablesOf(who), start);
    expect(await one(who, id)).toEqual(first);
    // When another window has taken them out there is nothing to ask any more
    await takeAllOut(who, id, (await thingsOf(who)).HoldingId[10]!); // the card that they made
    expect(done(await collections.update(who, call({ collectionId: id, completes, leaving: 1 }))).data).toEqual({ copies: 0 });
  });

  test("without its set keeps the limit to one game, and after a custom set takes every card", async () => {
    const who = await newPerson();
    const { setId, printingId } = await magic(1);
    const id = await make(who, "Only magic", { kind: "game", game: "magic" });
    for (const [completes, now] of [
      [{ kind: "set", setId }, { kind: "set" }], [null, { kind: "game", game: "magic" }],
      [{ kind: "customSet", customSetId: await customSet(who, "Mine", [printingId]) }, { kind: "customSet" }], [null, { kind: "all" }],
    ] as const) {
      done(await collections.update(who, call({ collectionId: id, completes })));
      expect((await one(who, id)).takes).toMatchObject(now);
    }
  });

  test("keeps its pages when its custom set goes away", async () => {
    const who = await newPerson();
    const list = [await magic(4), await pokemon(2), await magic(1), await magic(2)];
    const id = await make(who, "Chosen", { kind: "customSet", customSetId: await customSet(who, "Mine", list.map(({ printingId }) => printingId)) });
    for (const card of [await magic(2), await magic(1, "foil"), await pokemon(2), await magic(1), await magic(4)]) await put(who, id, await own(who, card.variantId));
    const [seen, start] = [await cardsOf(who, id, { missing: false }), await tablesOf(who)];
    expect(seen).toBe("4 2 1 2 1");
    const { changeId } = done(await collections.update(who, call({ collectionId: id, completes: null })));
    expect(await pages(who, id)).toMatchObject({ order: "hand", cards: seen, arranged: true });
    expect(await back(who, changeId)).toEqual([]);
    expectBack(await tablesOf(who), start);
  });

  test("is deleted without losing a copy", async () => {
    const who = await completePerson();
    const { CollectionId: [id] } = await thingsOf(who);
    const owned = async () => (await sql`SELECT holding_id, quantity FROM portfolio.holding WHERE user_id = ${who.userId} ORDER BY 1`.execute(db)).rows;
    const before = await owned();
    expect(await collections.remove(who, call({ collectionId: id }))).toEqual({ ok: true, data: { copies: 3 }, changeId: null });
    expect(await owned()).toEqual(before);
    expect(await collections.remove(who, call({ collectionId: id }))).toEqual(refused("notFound"));
    const { games } = done(await collections.pool(who, {})).data;
    expect(games.reduce((sum, { assigned }) => sum + assigned, 0)).toBe(5);
  });
});

describe("copies that go in and out", () => {
  test("what cannot go in stays out, and it is a refusal only when nothing can", async () => {
    const who = await newPerson();
    const [m1, m2, p1] = [await own(who, (await magic(1)).variantId, 3), await own(who, (await magic(2)).variantId), await own(who, (await pokemon(1)).variantId)];
    const { setId, printingId } = await magic(1);
    const all = await make(who, "Other");
    const limits = [["game", { kind: "game", game: "magic" }], ["set", { kind: "set", setId }], ["customSet", { kind: "customSet", customSetId: await customSet(who, "Mine", [printingId]) }]] as const;
    for (const [limit, choice] of limits) {
      const id = await make(who, limit, choice);
      expect(await collections.putIn(who, call({ collectionId: id, cards: [{ holdingId: p1, quantity: 1 }] }))).toEqual(refused("cardNotAccepted", { collectionId: id, name: limit, limit }));
    }
    const id = await make(who, "Magic", { kind: "game", game: "magic" });
    await put(who, all, m2);
    const cards = [m1, m2, p1].map((holdingId) => ({ holdingId, quantity: 9 }));
    const { data, changeId } = done(await collections.putIn(who, call({ collectionId: id, cards })));
    expect(data).toEqual({ copies: 3, show: [m1] });
    // It takes two of them, and none is free
    expect(await collections.putIn(who, call({ collectionId: id, cards }))).toEqual(
      refused("notEnoughFree", { free: 0, owned: 4, collections: [{ collectionId: id, name: "Magic", copies: 3 }, { collectionId: all, name: "Other", copies: 1 }] }));
    expect(await back(who, changeId)).toEqual([]);
    expect(await cardsOf(who, id)).toBe("");
    // A second copy has no new pocket, so all of them are shown
    await put(who, id, m1);
    expect((await put(who, id, m1)).data).toEqual({ copies: 1, show: [m1] });
  });

  test("two windows want the only free copy, and one gets it", async () => {
    const who = await newPerson();
    const [a, b, card] = [await make(who, "A"), await make(who, "B"), await own(who, (await magic(1)).variantId)];
    const answers = await Promise.all([a, b].map((collectionId) => collections.putIn(who, call({ collectionId, cards: [{ holdingId: card, quantity: 1 }] }))));
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    expect(answers.find(({ ok }) => !ok)).toMatchObject({ error: { code: "notEnoughFree", details: { free: 0, owned: 1, collections: [{ copies: 1 }] } } });
  });

  test("as many as there are leave, and it is a refusal only when none is inside", async () => {
    const who = await newPerson();
    const [id, one, two] = [await make(who, "A"), await own(who, (await magic(1)).variantId, 5), await own(who, (await magic(2)).variantId)];
    await put(who, id, [one, 3]);
    const out = (...cards: [string, number | null][]) => collections.takeOut(who, call({ collectionId: id, cards: cards.map(([holdingId, quantity]) => ({ holdingId, quantity })) }));
    expect(done(await out([one, 1])).data).toEqual({ copies: 1 });
    expect(done(await out([one, 9], [two, 1])).data).toEqual({ copies: 2 });
    expect(await out([one, null], [two, null])).toEqual(refused("changedMeanwhile"));
  });

  test("one button fills the places that have a free copy, with the best kept one", async () => {
    const who = await newPerson();
    const list = [await magic(4), await pokemon(2), await magic(1), await pokemon(1), await magic(2)];
    const id = await make(who, "Chosen", { kind: "customSet", customSetId: await customSet(who, "Mine", list.map(({ printingId }) => printingId)) });
    await own(who, (await magic(1)).variantId, 1, { condition: "PL" });
    const best = await own(who, (await magic(1, "foil")).variantId, 2, { condition: "MT" });
    await put(who, id, await own(who, (await magic(4)).variantId));
    await own(who, (await pokemon(1)).variantId);
    expect((await one(who, id)).goal).toMatchObject({ fillable: 2, elsewhere: 0 });
    expect((await one(who, id, "magic")).goal).toMatchObject({ fillable: 1 });
    const magicOnly = done(await collections.fill(who, call({ collectionId: id, game: "magic" })));
    expect(magicOnly.data).toEqual({ copies: 1, name: { text: "Wizard a 1", lang: "en" } });
    expect(done(await collections.copies(who, { collectionId: id, find: [best] })).data.found).toBe(2);
    expect(await back(who, magicOnly.changeId)).toEqual([]);
    const both = done(await collections.fill(who, call({ collectionId: id })));
    expect(both.data).toEqual({ copies: 2, name: null });
    expect(await cardsOf(who, id)).toBe("4 ?2 1 1 ?2");
    expect(await collections.fill(who, call({ collectionId: id }))).toEqual(refused("changedMeanwhile"));
    expect(await collections.fill(who, call({ collectionId: await make(who, "Without a set") }))).toEqual(refused("changedMeanwhile"));
    expect(await back(who, both.changeId)).toEqual([]);
    expect((await one(who, id)).copies).toBe(1);
  });
});

describe("pockets", () => {
  /** Cards 1 to `count` of Magic, in the order in which they came in. */
  async function binder(count: number) {
    const who = await newPerson();
    const id = await make(who, "Pages");
    const cards: string[] = [];
    for (let n = 1; n <= count; n++) cards.push((await magic(n)).variantId);
    for (const card of cards) await put(who, id, await own(who, card));
    const move = (n: number, from: number, to: number, other: number | null) => {
      const at = (pocket: number) => ({ page: Math.ceil(pocket / 9), pocket: ((pocket - 1) % 9) + 1 });
      return collections.moveCard(who, call({ collectionId: id, card: cards[n - 1]!, from: at(from), to: at(to), other: other === null ? null : cards[other - 1]! }));
    };
    return { who, id, move };
  }

  test("a card moves only when the pockets have what the screen shows", async () => {
    const { who, id, move } = await binder(4);
    const start = await tablesOf(who);
    const { changeId } = done(await move(1, 1, 6, null));
    expect(await pages(who, id)).toMatchObject({ cards: " 2 3 4  1", arranged: true });
    for (const wrong of [move(1, 1, 7, null), move(1, 6, 2, 3), move(1, 6, 2, null), move(2, 2, 1, 1), move(1, 6, 19, null)]) expect(await wrong).toEqual(refused("changedMeanwhile"));
    expect(await cardsOf(who, id)).toBe(" 2 3 4  1");
    expect(await back(who, changeId)).toEqual([]);
    expectBack(await tablesOf(who), start);
    expect(done(await move(1, 1, 1, null)).changeId).toBeNull();
  });

  test("two windows swap the same cards, and only one swap is done", async () => {
    const { who, id, move } = await binder(3);
    const answers = await Promise.all([move(1, 1, 3, 3), move(1, 1, 3, 3)]);
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    expect(answers.find(({ ok }) => !ok)).toEqual(refused("changedMeanwhile"));
    expect(await cardsOf(who, id)).toBe("3 2 1");
  });

  test("an order is kept, or the cards go back to the one in which they came in", async () => {
    const { who, id, move } = await binder(5);
    const kept = done(await collections.keepOrder(who, call({ collectionId: id, order: "value" })));
    expect(await pages(who, id)).toMatchObject({ cards: "5 4 3 2 1", arranged: true });
    expect(done(await collections.keepOrder(who, call({ collectionId: id, order: "value" }))).changeId).toBeNull();
    done(await move(5, 1, 9, null));
    const arrival = done(await collections.backToArrival(who, call({ collectionId: id })));
    expect(await pages(who, id)).toMatchObject({ cards: "1 2 3 4 5", arranged: false });
    expect(done(await collections.backToArrival(who, call({ collectionId: id }))).changeId).toBeNull();
    expect(await back(who, arrival.changeId)).toEqual([]);
    expect(await cardsOf(who, id)).toBe(" 4 3 2 1    5");
    expect(await back(who, kept.changeId)).toEqual([]);
    // The card that somebody has moved by hand since then stays there
    expect(await cardsOf(who, id)).toBe("1 2 3 4     5");
  });
});

test("just after a start, a collection of one game needs only the connection of its transaction", async () => {
  const who = await newPerson();
  vi.resetModules(); // nothing has been read yet, not even the ids of the games
  const { create } = await import("@/server/collections/collections.ts");
  let free = () => {};
  const until = new Promise<void>((resolve) => (free = resolve));
  const others = Array.from({ length: 9 }, () => db.connection().execute(() => until)); // all the others of the pool
  try {
    done(await create(who, call({ name: "Magic", description: "", hue: 10, takes: { kind: "game", game: "magic" } })));
  } finally {
    free();
    await Promise.all(others);
  }
});
