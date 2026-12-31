// The pages and the table of a collection (WU-47, steps 2 to 4).
import { beforeAll, expect, test } from "vitest";
import * as contracts from "@/contracts/collections.ts";
import { resultOf } from "@/contracts/core.ts";
import * as collections from "@/server/collections/collections.ts";
import { version, type Version } from "./cards.ts";
import { cardsOf, customSet, make, pages, put, takeAllOut, twoExpansions } from "./collections.help.ts";
import { call, done, newPerson, own } from "./help.ts";

let magic: (n: number, words?: string) => Promise<Version>, pokemon: (n: number) => Promise<Version>;
beforeAll(async () => ({ magic, pokemon } = await twoExpansions()));

test("by hand: the pockets as they are, and the grey ones only when somebody has arranged the cards", async () => {
  const who = await newPerson();
  const id = await make(who, "Mixed");
  const [p1, m2, m3] = [await own(who, (await pokemon(1)).variantId), await own(who, (await magic(2)).variantId), await own(who, (await magic(3)).variantId)];
  await put(who, id, p1, m2, m3);
  expect(await pages(who, id)).toMatchObject({ order: "hand", missing: false, cards: "1 2 3", total: 3, pages: 1, movable: true, grey: false, arranged: false });
  // Nobody has moved a card, so those of the other games are left out
  expect(await pages(who, id, { game: "magic" })).toMatchObject({ cards: "2 3", total: 2, movable: false, grey: false });
  expect(await pages(who, id, { game: "magic", grey: true })).toMatchObject({ cards: "(pokemon) 2 3", total: 2, grey: true });

  // 3, 1, 2 by hand. Then the 3 leaves, and 1, 2 are in the order of arrival again
  const at = (pocket: number) => ({ page: 1, pocket });
  const card = async (one: Promise<Version>) => (await one).variantId;
  done(await collections.moveCard(who, call({ collectionId: id, card: await card(magic(3)), from: at(3), to: at(1), other: await card(pokemon(1)) })));
  done(await collections.moveCard(who, call({ collectionId: id, card: await card(pokemon(1)), from: at(3), to: at(2), other: await card(magic(2)) })));
  expect(await pages(who, id, { game: "magic" })).toMatchObject({ cards: "3 (pokemon) 2", total: 2, grey: true, arranged: true });
  await takeAllOut(who, id, m3);
  expect(await cardsOf(who, id, { game: "magic", grey: true })).toBe(" (pokemon) 2");
  expect(await pages(who, id, { game: "magic" })).toMatchObject({ cards: " 2", grey: false, arranged: true });
  expect(await pages(who, id)).toMatchObject({ cards: " 1 2", movable: true, arranged: true });
  // A search and every other order are one line of cards
  expect(await pages(who, id, { search: "wizard" })).toMatchObject({ cards: "2", total: 1, movable: false, grey: false });
  expect(await pages(who, id, { order: "value", grey: true, game: "pokemon" })).toMatchObject({ cards: "1", movable: false, grey: false });
  expect(await pages(who, id, { search: "nobody has this" })).toMatchObject({ cards: "", total: 0, pages: 1, sheets: [1] });
});

test("a full last page has an empty one after it, and a card opens its page", async () => {
  const who = await newPerson();
  const id = await make(who, "Many");
  const holdings: string[] = [];
  for (let n = 1; n <= 27; n++) holdings.push(await own(who, (await magic(n)).variantId));
  const first = done(await collections.putIn(who, call({ collectionId: id, cards: holdings.toReversed().map((holdingId) => ({ holdingId, quantity: 1 })) })));
  // All the cards of one call arrive together, so they follow the numbers
  expect(first.data).toEqual({ copies: 27, show: expect.arrayContaining(holdings) });
  expect(await pages(who, id)).toMatchObject({ cards: Array.from({ length: 27 }, (_, i) => i + 1).join(" "), pages: 4, sheets: [1, 2, 3, 4], arranged: false });
  expect(await pages(who, id, { order: "number" })).toMatchObject({ pages: 3 });
  expect(await pages(who, id, { from: 3, pages: 1 })).toMatchObject({ cards: "19 20 21 22 23 24 25 26 27", sheets: [3] });
  expect(await pages(who, id, { from: 9 })).toMatchObject({ cards: "", sheets: [], pages: 4 });

  expect(await pages(who, id, { find: [holdings[19]!, holdings[25]!], pages: 2 })).toMatchObject({ found: { page: 3, pocket: 2 }, sheets: [2, 3] });
  expect(await pages(who, id, { find: [holdings[0]!], pages: 2, from: 3 })).toMatchObject({ found: { page: 1, pocket: 1 }, sheets: [1, 2] });
  expect(await pages(who, id, { find: [holdings[0]!], search: "9", from: 1 })).toMatchObject({ found: null, sheets: [1] });

  await takeAllOut(who, id, holdings[26]!);
  expect(await pages(who, id)).toMatchObject({ pages: 3 });
  // One more than the pages that are there: a wide screen shows it beside the last one
  const move = async (page: number) => collections.moveCard(who, call({ collectionId: id, card: (await magic(1)).variantId, from: { page: 1, pocket: 1 }, to: { page, pocket: 1 }, other: null }));
  expect(await move(5)).toMatchObject({ ok: false, error: { code: "changedMeanwhile" } });
  expect(await move(4)).toMatchObject({ ok: true });
});

test("the orders", async () => {
  const who = await newPerson();
  const id = await make(who, "Sorted");
  // By price 2f is 102, 3 is 3. Each name has another first letter: 1 a, 2 h, 3 o, 4 v
  for (const [n, words, copies] of [[4, "normal", 1], [2, "foil", 1], [1, "normal", 3], [3, "normal", 1]] as const) await put(who, id, [await own(who, (await magic(n, words)).variantId, copies), copies]);
  await put(who, id, await own(who, (await pokemon(1)).variantId));
  await put(who, id, await own(who, (await version("SVP SWSH020", "holo staff+worlds-2019")).variantId)); // without a price
  expect(await cardsOf(who, id)).toBe("4 2 1x3 3 1 SWSH020");
  expect(await cardsOf(who, id, { order: "value" })).toBe("2 1 4 3 1x3 SWSH020");
  expect(await cardsOf(who, id, { order: "recent" })).toBe("SWSH020 1 3 1x3 2 4");
  expect(await cardsOf(who, id, { order: "name", game: "magic" })).toBe("1x3 2 3 4");
  expect(await cardsOf(who, id, { order: "number", game: "magic" })).toBe("1x3 2 3 4");
  // Without a set the places change nothing
  expect(await pages(who, id, { order: "value", missing: true })).toMatchObject({ order: "value", missing: false });
});

test("an expansion to complete: one place for each card, and the missing ones between the others", async () => {
  const who = await newPerson();
  const { setId } = await magic(1);
  const id = await make(who, "All of them", { kind: "set", setId });
  const other = await make(who, "Elsewhere");
  const [three, foil, five, , eight] = await Promise.all([magic(3), magic(3, "foil"), magic(5), magic(7), magic(8)].map(async (one) => own(who, (await one).variantId)));
  const kept = await own(who, (await magic(7, "foil")).variantId, 1, { condition: "MT" });
  await put(who, id, five!, three!, foil!);
  await put(who, other, eight!);
  const binder = await pages(who, id);
  expect(binder).toMatchObject({ order: "number", missing: true, total: 31, pages: 4, movable: false, grey: false });
  expect(binder.cards).toMatch(/^\?1 \?2 3 3 \?4 5 \?6 \?7 \?8 \?9 .* \?30$/);
  expect(await cardsOf(who, id, { missing: false })).toBe("5 3 3");
  expect(await cardsOf(who, id, { missing: false, order: "number" })).toBe("3 3 5");
  expect(await cardsOf(who, id, { game: "pokemon" })).toBe("");
  expect(await cardsOf(who, id, { search: "wizard c" })).toBe("5");
  expect(await cardsOf(who, id, { search: "wizard h" })).toBe("?2 ?28");
  expect(await cardsOf(who, id, { search: "many" })).toBe(""); // the name of the expansion would find every card

  const { sheets: [first] } = done(await collections.binder(who, { collectionId: id })).data;
  expect(first!.pockets[7]).toMatchObject({ kind: "missing", printing: { number: "7" }, free: kept, elsewhere: null }); // the best kept one, in any finish
  expect(first!.pockets[8]).toMatchObject({ kind: "missing", printing: { number: "8" }, free: null, elsewhere: "Elsewhere" });
  expect(first!.pockets[0]).toMatchObject({ kind: "missing", printing: { number: "1" }, free: null, elsewhere: null });
  const table = done(await collections.copies(who, { collectionId: id })).data;
  expect(table).toMatchObject({ total: 31, pages: 1, order: "number", missing: true });
  expect(table.items[7]).toMatchObject({ kind: "missing", printing: { number: "7" }, lowest: "7.00", free: kept });
  // The three numbers agree: the page, the list and the cards on the screen
  const progress = { have: 2, places: 30, unknown: 0 };
  expect(done(await collections.one(who, { collectionId: id })).data).toMatchObject({ copies: 3, cards: 2, free: 2, goal: { progress, whole: progress, fillable: 1, elsewhere: 1 } });
  expect(done(await collections.list(who, {})).data.collections[0]).toMatchObject({ collectionId: id, progress });
  // Not of this game, so there is nothing to see
  expect(done(await collections.one(who, { collectionId: id, game: "pokemon" })).data).toMatchObject({
    fits: false, copies: 0, cards: 0, free: 0, value: { value: "0.00", priced: 0, unpriced: 0 }, games: [{ game: "yugioh", copies: 0 }, { game: "pokemon", copies: 0 }, { game: "magic", copies: 3 }],
    goal: { progress: { have: 0, places: 0, unknown: 0 }, whole: progress, fillable: 0, elsewhere: 0 },
  });
});

test("the places of Yu-Gi-Oh!: two codes or more rarities of a card are one place, a withdrawn card is none, and the unknown ones are only counted", async () => {
  const who = await newPerson();
  const setOf = async (code: string, words: string | null = null, rarity?: string) => {
    const { setId } = await version(code, words, { rarity });
    return make(who, code, { kind: "set", setId });
  };
  const progress = async (collectionId: string) => done(await collections.one(who, { collectionId })).data.goal!.progress;
  const lob = await setOf("LOB-005", "first");
  expect([await cardsOf(who, lob), await progress(lob)]).toEqual(["?LOB-001 ?LOB-005 ?LOB-010 ?LOB-E005", { have: 0, places: 4, unknown: 0 }]);
  await put(who, lob, await own(who, (await version("LOB-EN005")).variantId)); // the other code fills the same place
  expect([await cardsOf(who, lob), await progress(lob)]).toEqual(["?LOB-001 LOB-EN005 ?LOB-010 ?LOB-E005", { have: 1, places: 4, unknown: 0 }]);

  expect(await cardsOf(who, await setOf("RA05-EN057", "first", "Secret Rare"))).toBe("?RA05-EN057");
  const nech = await setOf("NECH-EN099");
  await put(who, nech, await own(who, (await version("NECH-EN099")).variantId));
  expect([await cardsOf(who, nech), await progress(nech)]).toEqual(["?NECH-EN010 ?NECH-ENS10 NECH-EN099", { have: 0, places: 2, unknown: 0 }]);
  // The source counts four cards and lists two of them
  const short = await setOf("SGX3-ENA01");
  expect([await cardsOf(who, short), await progress(short)]).toEqual(["?SGX3-ENA01 ?SGX3-ENS01", { have: 0, places: 4, unknown: 2 }]);
});

test("a custom set: the order of its list, the second version after it, and the grey places of the other games", async () => {
  const who = await newPerson();
  const list = [await magic(4), await pokemon(2), await magic(1), await pokemon(1), await magic(2)];
  const set = await customSet(who, "Mine", list.map(({ printingId }) => printingId), (i) => i * 3 + 2); // with holes in the column
  const id = await make(who, "Chosen", { kind: "customSet", customSetId: set });
  const [normal, foil, two] = [await own(who, (await magic(1)).variantId), await own(who, (await magic(1, "foil")).variantId), await own(who, (await magic(2)).variantId)];
  await put(who, id, foil, normal, two);
  expect(await pages(who, id)).toMatchObject({ order: "number", missing: true, cards: "?4 ?2 1 ?1 2 1", total: 6, movable: false, grey: false });
  expect(await pages(who, id, { missing: false })).toMatchObject({ order: "number", missing: false, cards: "1 2 1", grey: false });
  expect(await pages(who, id, { game: "magic", grey: false })).toMatchObject({ cards: "?4 (pokemon) 1 (pokemon) 2 1", total: 4, grey: true });
  expect(await pages(who, id, { game: "magic", search: "wizard" })).toMatchObject({ cards: "?4 1 2 1", grey: false });
  expect(await pages(who, id, { order: "hand", missing: false })).toMatchObject({ cards: "1 1 2", order: "hand", movable: true });
  expect(done(await collections.one(who, { collectionId: id, game: "pokemon" })).data).toMatchObject({
    fits: true, copies: 0, goal: { progress: { have: 0, places: 2, unknown: 0 }, whole: { have: 2, places: 5, unknown: 0 } } });
  // The second version is the foil one or the normal one by the turn, and never by the version
  const { sheets: [sheet] } = done(await collections.binder(who, { collectionId: id })).data;
  expect([sheet!.pockets[2], sheet!.pockets[5]]).toMatchObject([{ version: { finish: "foil" } }, { version: { finish: "normal" } }]);
});

test("the table: a row for each language and condition, together by card, with what could still go in", async () => {
  const who = await newPerson();
  const id = await make(who, "Table");
  const { variantId } = await magic(9);
  const played = await own(who, variantId, 5, { condition: "PL", lang: "en" });
  const perfect = await own(who, variantId, 2, { condition: "MT", lang: "it" });
  const ten = await own(who, (await magic(10)).variantId);
  await put(who, id, [played, 3], ten, perfect);
  const { items, ...rest } = done(await collections.copies(who, { collectionId: id })).data;
  expect(rest).toEqual({ page: 1, pages: 1, total: 3, order: "hand", missing: false, found: null });
  expect(items.map((row) => row.kind === "copies" && [row.holdingId, row.condition, row.lang, row.copies, row.free])).toEqual([[perfect, "MT", "it", 1, 1], [played, "PL", "en", 3, 2], [ten, "NM", "it", 1, 0]]);
  const row = items[1] as Extract<(typeof items)[number], { kind: "copies" }>;
  expect(Number(row.value)).toBeCloseTo(3 * Number(row.price), 1);
  expect(done(await collections.copies(who, { collectionId: id, page: 7, find: [ten] })).data).toMatchObject({ page: 1, found: 2 });
  expect(done(await collections.copies(who, { collectionId: id, page: 7 })).data).toMatchObject({ page: 7, pages: 1, total: 3, items: [], found: null });

  // The pocket has one picture for all of them, with the language and the price of the kind with the most copies
  const { sheets: [sheet] } = done(await collections.binder(who, { collectionId: id })).data;
  expect(sheet!.pockets[0]).toMatchObject({ kind: "card", copies: 4, lang: "en", price: row.price, holdingId: null });
  expect(sheet!.pockets[1]).toMatchObject({ kind: "card", copies: 1, holdingId: ten });
  expect(done(await collections.kinds(who, { collectionId: id, variantId })).data.kinds).toEqual([
    { holdingId: perfect, lang: "it", condition: "MT", copies: 1, free: 1 }, { holdingId: played, lang: "en", condition: "PL", copies: 3, free: 2 }]);
  // Neither inside nor free: nothing to say
  const elsewhere = await make(who, "Other");
  expect(done(await collections.kinds(who, { collectionId: elsewhere, variantId: (await magic(10)).variantId })).data.kinds).toEqual([]);
  expect(await collections.kinds(who, { collectionId: id, variantId: "999999999" })).toMatchObject({ ok: false, error: { code: "notFound" } });
});

test("a pocket says what tells it apart from another one with the same picture, and only while the other one is there", async () => {
  const who = await newPerson();
  const id = await make(who, "Twins");
  const [normal, foil] = [await own(who, (await magic(6)).variantId, 1, { lang: "it" }), await own(who, (await magic(6, "foil")).variantId, 1, { lang: "en" })];
  const tells = async () => done(await collections.binder(who, { collectionId: id })).data.sheets[0]!.pockets.flatMap((pocket) => (pocket.kind === "card" ? [pocket.tells] : []));
  await put(who, id, normal);
  expect(await tells()).toEqual([[]]);
  await put(who, id, foil);
  const both = await tells();
  expect(both).toHaveLength(2);
  for (const words of both) expect(words.length).toBeGreaterThan(0);
  await takeAllOut(who, id, normal);
  expect(await tells()).toEqual([[]]);
});

test("a page is whole also when another window changes it while it is read", async () => {
  const who = await newPerson();
  const { setId } = await magic(1);
  const id = await make(who, "Busy", { kind: "set", setId });
  const holdings: string[] = [];
  for (let n = 1; n <= 12; n++) holdings.push(await own(who, (await magic(n)).variantId));
  const cards = holdings.map((holdingId) => ({ holdingId, quantity: 1 }));
  let busy = true;
  const changes = (async () => {
    for (let i = 0; i < 40; i++) {
      done(await collections.putIn(who, call({ collectionId: id, cards })));
      await takeAllOut(who, id, ...holdings);
    }
  })().finally(() => (busy = false));
  const seen = new Set<number>();
  while (busy) {
    const answers = [
      [contracts.binder, await collections.binder(who, { collectionId: id, order: "hand", missing: false })], [contracts.copies, await collections.copies(who, { collectionId: id })],
      [contracts.one, await collections.one(who, { collectionId: id })], [contracts.offer, await collections.offer(who, { collectionId: id })],
    ] as const;
    for (const [contract, answer] of answers) expect(resultOf(contract).safeParse(answer).error, contract.name).toBeUndefined();
    // All the cards come and go together
    const [binder, table, { data: page }, { data: offer }] = [done(answers[0][1]).data, done(answers[1][1]).data, done(answers[2][1]), done(answers[3][1])];
    expect([0, 12]).toContain(binder.total);
    expect(binder.sheets.flatMap(({ pockets }) => pockets).filter(({ kind }) => kind === "card")).toHaveLength(binder.total);
    expect([0, 12]).toContain(table.items.filter(({ kind }) => kind === "copies").length);
    expect([page.copies + page.free, page.goal!.progress.have + page.goal!.fillable]).toEqual([12, 12]);
    expect(offer.items).toHaveLength(offer.free);
    seen.add(binder.total);
  }
  await changes;
  expect(seen.size).toBe(2);
});
