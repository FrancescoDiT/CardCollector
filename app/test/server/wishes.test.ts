import { beforeAll, describe, expect, test, vi } from "vitest";
import { undo } from "@/server/changes/changes.ts";
import * as collections from "@/server/collections/collections.ts";
import { db, sql } from "@/server/db.ts";
import { withLock } from "@/server/operation.ts";
import type { Viewer } from "@/server/session.ts";
import { self } from "@/server/subject.ts";
import { addMany, putBackWishes, removeAdded, takeWish, wishesOf } from "@/server/wishes/add-and-remove.ts";
import { wishStart } from "@/server/wishes/wish-start.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { customSet, make, twoExpansions } from "./collections.help.ts";
import { call, done, newPerson, own, refused } from "./help.ts";
import { expectBack, tablesOf } from "./tables.ts";
import { check, euro, listed, oneOf, setPrice, whileChecking, wish } from "./wishes.help.ts";
import { randomWishes } from "./wishes.random.ts";

let magic: Awaited<ReturnType<typeof twoExpansions>>["magic"];
let pokemon: Awaited<ReturnType<typeof twoExpansions>>["pokemon"];
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});

const takeBack = (who: Viewer, changeId: string | null) => undo(who, call({ changeId: changeId! }));
const missing = refused("undoRefused", { reason: "missing", copies: null, collections: [] });
const idsIn = async (who: Viewer, input?: Parameters<typeof listed>[1]) => (await listed(who, input)).items.map(({ wishId }) => wishId);
/** The rows of the wishes as PostgreSQL writes them, with their microseconds. */
const rowsOf = async ({ userId }: Viewer) =>
  (await sql<{ row: string }>`SELECT to_jsonb(w)::text AS row FROM portfolio.wishlist_item w WHERE user_id = ${userId} ORDER BY added_at DESC, wishlist_item_id`.execute(db)).rows.map(({ row }) => row);
const noticeOf = async (wishId: string) =>
  (await sql<{ on: string | null; price: string | null; read: boolean }>`
    SELECT triggered_on AS on, triggered_price AS price, read_at IS NOT NULL AS read FROM portfolio.wishlist_item WHERE wishlist_item_id = ${wishId}`.execute(db)).rows[0]!;

// ---------- what a wish shows ----------

test("the copies of a card are numbered from the newest, everywhere", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  const { printingId } = await magic(3);
  const { ids: [first] } = await wish(who, { printingId });
  const { ids: [second, third] } = await wish(who, { printingId, copies: 2 });
  await wish(who, { printingId: (await magic(4)).printingId });
  await wish(other, { printingId });
  const rows = (await listed(who, { printingId })).items;
  expect(rows.map(({ wishId, copy, copies }) => [wishId, copy, copies])).toEqual([[second, 1, 3], [third, 2, 3], [first, 3, 3]]);
  for (const row of rows) expect(await oneOf(who, row.wishId)).toEqual(row);
  expect((await listed(who)).total).toBe(4);
});

test("the version shown is the one asked for or the cheapest, and it gives the price", async () => {
  const who = await newPerson();
  const [normal, foil, only] = [await magic(5), await magic(5, "foil"), await pokemon(1)];
  const { ids: [any] } = await wish(who, { printingId: normal.printingId });
  const { ids: [exact] } = await wish(who, { printingId: foil.printingId, variantId: foil.variantId });
  expect(await oneOf(who, any!)).toMatchObject({ variantId: null, shown: { variantId: normal.variantId, version: { finish: "normal" }, price: "5.00" } });
  expect(await oneOf(who, exact!)).toMatchObject({ variantId: foil.variantId, shown: { variantId: foil.variantId, version: { finish: "foil" }, price: "105.00" } });
  const { ids: [single] } = await wish(who, { printingId: only.printingId, variantId: only.variantId });
  expect((await oneOf(who, single!)).shown).toEqual({ variantId: only.variantId, version: null, price: "51.00" });
  // Without a price of the version asked for there is no price, also when another version has one.
  const unpriced = await magic(29);
  await setPrice(unpriced.variantId, null);
  const { ids: [none] } = await wish(who, { printingId: unpriced.printingId, variantId: unpriced.variantId, limit: euro(1) });
  expect(await oneOf(who, none!)).toMatchObject({ shown: { variantId: unpriced.variantId, price: null }, within: false, over: null });
});

test("within the limit or above it, as the two amounts on the screen say", async () => {
  const who = await newPerson();
  const { printingId } = await magic(10);
  const limited = async (limit: Parameters<typeof wish>[1]["limit"]) => oneOf(who, (await wish(who, { printingId, limit })).ids[0]!);
  expect(await limited(null)).toMatchObject({ limit: null, within: false, over: null });
  expect(await limited(euro(10))).toMatchObject({ limit: { typed: euro(10), amount: "10.00" }, within: true, over: null });
  expect(await limited(euro(8))).toMatchObject({ within: false, over: 0.25 });
  // One euro is 1.1 dollars in the small database, so ten euro are eleven dollars.
  const dollars = (amount: string) => ({ amount, currency: "USD" as const });
  expect(await limited(dollars("11.00"))).toMatchObject({ limit: { typed: dollars("11.00"), amount: "10.00" }, within: true, over: null });
  const above = await limited(dollars("10.99"));
  expect(above).toMatchObject({ within: false });
  expect(above.over).toBeCloseTo(0.01 / 10.99, 6);
  // Rounded it would be zero, which the contract refuses.
  const expensive = await magic(28);
  await setPrice(expensive.variantId, 5000);
  const { ids: [almost] } = await wish(who, { printingId: expensive.printingId, variantId: expensive.variantId, limit: euro(4999.99) });
  expect((await oneOf(who, almost!)).over).toBeGreaterThan(0);
});

test("each order has the empty ones last, and the newest first among equals", async () => {
  const who = await newPerson();
  const add = async (n: number, limit: number | null = null) => (await wish(who, { printingId: (await magic(n)).printingId, limit: limit === null ? null : euro(limit) })).ids[0]!;
  const unpriced = await magic(27);
  for (const words of ["normal", "foil"]) await setPrice((await magic(27, words)).variantId, null);
  const [far, near, free, none, again] = [await add(12, 6), await add(3, 2), await add(9), (await wish(who, { printingId: unpriced.printingId, limit: euro(5) })).ids[0]!, await add(9)];
  expect(await idsIn(who)).toEqual([again, none, free, near, far]);
  expect(await idsIn(who, { order: "limit" })).toEqual([near, far, again, none, free]);
  expect(await idsIn(who, { order: "price" })).toEqual([near, again, free, far, none]);
  const names = (await listed(who, { order: "name" })).items.map(({ printing }) => printing.name.text);
  expect(names).toEqual([...names].sort());
  expect(done(await wishes.totals(who, { game: null })).data).toEqual({ all: { value: "33.00", priced: 4, unpriced: 1 }, within: { value: "0.00", priced: 0, unpriced: 0 } });
});

test("the order by name follows the language of who looks", async () => {
  const who = await newPerson();
  await addCards({ game: "magic", code: "NM", name: "Names", slug: "names", released: "2020-01-01", cards: [
    { number: "1", name: "Apple", it: "Zucca", versions: { normal: 1 } }, { number: "2", name: "Zebra", it: "Ape", versions: { normal: 2 } }] });
  for (const n of [1, 2]) await wish(who, { printingId: (await version(`NM ${n}`)).printingId });
  const names = async (viewer: Viewer) => (await listed(viewer, { order: "name" })).items.map(({ printing }) => printing.name.text);
  expect(await names(who)).toEqual(["Apple", "Zebra"]);
  expect(await names({ ...who, language: "it" })).toEqual(["Ape", "Zucca"]);
});

test("the pages, the games and the numbers of the tabs", async () => {
  const who = await newPerson();
  for (const n of [1, 2]) await wish(who, { printingId: (await magic(n)).printingId, copies: 40, limit: euro(1) });
  await wish(who, { printingId: (await pokemon(2)).printingId });
  const pages = [await listed(who, { game: "magic" }), await listed(who, { game: "magic", page: 2 }), await listed(who, { game: "magic", page: 3 })];
  expect(pages.map(({ items, page, pages: all, total }) => [items.length, page, all, total])).toEqual([[60, 1, 2, 80], [20, 2, 2, 80], [0, 3, 2, 80]]);
  expect(new Set(pages.flatMap(({ items }) => items.map(({ wishId }) => wishId))).size).toBe(80);
  expect(await listed(who, { game: "yugioh" })).toEqual({ items: [], page: 1, pages: 1, total: 0 });
  expect(done(await wishes.counts(who, { game: "magic" })).data).toEqual({ wishes: { here: 80, everywhere: 81 }, alerts: { here: 0, everywhere: 0 } });
  expect(done(await wishes.totals(who, { game: "magic" })).data).toEqual({ all: { value: "120.00", priced: 80, unpriced: 0 }, within: { value: "40.00", priced: 40, unpriced: 0 } });
});

test("what the person already has of the card, in every version, and the picture of the language asked for", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  await own(who, (await magic(6)).variantId, 2);
  await own(who, (await magic(6, "foil")).variantId, 1, { lang: "en" });
  await own(who, (await magic(7)).variantId, 5);
  await own(other, (await magic(6)).variantId, 9);
  const { printingId } = await magic(6);
  await asOwner((user) => user.query(`
    INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code, image_small_url) SELECT $1, lang, '6', 'https://example.com/' || lang FROM unnest('{en,it,ja}'::text[]) lang
    ON CONFLICT (printing_id, lang_code) DO UPDATE SET image_small_url = excluded.image_small_url`, [printingId]));
  const seen = async (lang: "ja" | "de" | null) => oneOf(who, (await wish(who, { printingId, lang })).ids[0]!);
  expect(await seen(null)).toMatchObject({ owned: 3, printing: { picture: { lang: "it" } } }); // the language of the person's cards
  expect(await seen("ja")).toMatchObject({ lang: "ja", printing: { picture: { lang: "ja" } } });
  expect(await seen("de")).toMatchObject({ lang: "de", printing: { picture: { lang: "it" } } });
});

// ---------- the collection of a wish ----------

describe("the collection of a wish", () => {
  test("takes the card, or the wish is refused with its limit", async () => {
    const [who, other] = [await newPerson(), await newPerson()];
    const [inside, outside, otherGame] = [await magic(1), await magic(2), await pokemon(1)];
    const list = await customSet(who, "Only one", [inside.printingId]);
    const [all, game, set, custom] = [
      await make(who, "All"), await make(who, "Magic", { kind: "game", game: "magic" }), await make(who, "Set", { kind: "set", setId: inside.setId }), await make(who, "List", { kind: "customSet", customSetId: list })];
    const ask = async (collectionId: string, printingId: string) => {
      const answer = await wishes.add(who, call({ printingId, collectionId }));
      return answer.ok ? "yes" : answer.error;
    };
    for (const collectionId of [all, game, set, custom]) expect(await ask(collectionId, inside.printingId)).toBe("yes");
    expect(await ask(all, otherGame.printingId)).toBe("yes");
    expect(await ask(game, otherGame.printingId)).toEqual(refused("cardNotAccepted", { collectionId: game, name: "Magic", limit: "game" }).error);
    expect(await ask(set, otherGame.printingId)).toEqual(refused("cardNotAccepted", { collectionId: set, name: "Set", limit: "set" }).error);
    expect(await ask(custom, outside.printingId)).toEqual(refused("cardNotAccepted", { collectionId: custom, name: "List", limit: "customSet" }).error);
    expect(await ask(await make(other, "Hers"), inside.printingId)).toEqual(refused("notFound").error);
  });

  test("is hidden as long as it does not take the card any more", async () => {
    const who = await newPerson();
    const collectionId = await make(who, "Changes");
    const { ids: [id] } = await wish(who, { printingId: (await magic(8)).printingId, collectionId });
    expect((await oneOf(who, id!)).collection).toEqual({ collectionId, name: "Changes", hue: 10 });
    done(await collections.update(who, call({ collectionId, completes: { kind: "set", setId: (await pokemon(1)).setId } })));
    expect((await oneOf(who, id!)).collection).toBeNull();
    expect((await listed(who)).items[0]!.collection).toBeNull();
    expect((await wishStart(self(who), who, id!))!.start.collectionId).toBeNull();
  });
});

// ---------- add, one more, remove ----------

test("a card or a version that is not there is not found, and nothing is written", async () => {
  const who = await newPerson();
  const [card, another] = [await magic(1), await magic(2)];
  await addCards({ game: "magic", code: "NV", name: "No versions", slug: "no-versions", released: "2020-01-01", cards: [{ number: "1", name: "Nobody can own it", versions: {} }] });
  const { rows: [bare] } = await sql<{ id: string }>`SELECT printing_id::text AS id FROM catalog.printing p JOIN catalog.card_set s USING (set_id) WHERE s.slug = 'no-versions'`.execute(db);
  for (const input of [{ printingId: "999999999" }, { printingId: bare!.id }, { printingId: card.printingId, variantId: another.variantId }, { printingId: card.printingId, variantId: "999999999" }])
    expect(await wishes.add(who, call(input))).toEqual(refused("notFound"));
  const { ids: [id] } = await wish(who, { printingId: card.printingId });
  for (const input of [{ printingId: "999999999" }, { printingId: bare!.id }, { variantId: another.variantId }, { variantId: "999999999" }])
    expect(await wishes.change(who, call({ wishId: id!, ...input }))).toEqual(refused("notFound"));
  expect((await listed(who)).total).toBe(1);
});

test("one more goes right after the ones of the same card, with the same data and the same notice", async () => {
  const who = await newPerson();
  const { printingId, variantId } = await magic(5);
  await wish(who, { printingId: (await magic(9)).printingId });
  const { ids } = await wish(who, { printingId, variantId, copies: 2, limit: euro(6), lang: "it", note: "Same" });
  await wish(who, { printingId: (await magic(11)).printingId });
  await check();
  const before = await tablesOf(who);
  const { data: { wishId }, changeId } = done(await wishes.oneMore(who, call({ wishId: ids[0]! })));
  expect(await idsIn(who, { printingId })).toEqual([...ids, wishId]);
  expect((await idsIn(who)).slice(1, 4)).toEqual([...ids, wishId]);
  expect(await noticeOf(wishId)).toEqual(await noticeOf(ids[0]!));
  expect(await oneOf(who, wishId)).toMatchObject({ lang: "it", note: "Same", limit: { typed: euro(6) }, copy: 3, copies: 3 });
  done(await takeBack(who, changeId));
  expectBack(await tablesOf(who), before);
  expect(await wishes.oneMore(who, call({ wishId }))).toEqual(refused("notFound"));
});

test("500 wishes removed and put back are the same rows, to the microsecond", async () => {
  const who = await newPerson();
  const { userId } = who;
  await sql`
    INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id, lang_code, max_price, currency, note, added_at, triggered_on, triggered_price, read_at)
    SELECT ${userId}, v.printing_id, CASE n % 3 WHEN 0 THEN v.variant_id END, 'it', 5 + n, 'EUR', 'number ' || n, now() - n * interval '1.000001 second',
           CASE n % 5 WHEN 0 THEN current_date - 3 END, CASE n % 5 WHEN 0 THEN 4.5 END, CASE n % 10 WHEN 0 THEN now() END
      FROM generate_series(1, 520) n JOIN LATERAL (SELECT * FROM catalog.printing_variant ORDER BY variant_id OFFSET n % 40 LIMIT 1) v ON true`.execute(db);
  const before = await rowsOf(who);
  const ids = await sql<{ id: string }>`SELECT wishlist_item_id::text AS id FROM portfolio.wishlist_item WHERE user_id = ${userId} ORDER BY wishlist_item_id LIMIT 500`.execute(db);
  const { data, changeId } = done(await wishes.remove(who, call({ wishIds: ids.rows.map(({ id }) => id) })));
  expect(data).toEqual({ removed: 500 });
  expect(await rowsOf(who)).toHaveLength(20);
  expect(done(await takeBack(who, changeId)).data.notes).toEqual([]);
  expect(await rowsOf(who)).toEqual(before);
  expect(await wishes.remove(who, call({ wishIds: ["999999999"] }))).toEqual(refused("notFound"));
});

describe("the undo of the wishes", () => {
  test("of an addition takes away what is still there, and is refused when nothing is", async () => {
    const who = await newPerson();
    const { ids, changeId } = await wish(who, { printingId: (await magic(1)).printingId, copies: 3 });
    const { changeId: removal } = done(await wishes.remove(who, call({ wishIds: ids.slice(0, 2) })));
    done(await takeBack(who, changeId));
    expect(await idsIn(who)).toEqual([]);
    // Their addition does not count any more, so the two that were removed stay away.
    expect(done(await takeBack(who, removal)).data.notes).toEqual([]);
    expect(await idsIn(who)).toEqual([]);

    const { ids: [id], changeId: addition } = await wish(who, { printingId: (await magic(1)).printingId });
    const { changeId: gone } = done(await wishes.remove(who, call({ wishIds: [id!] })));
    expect(await takeBack(who, addition)).toEqual(missing);
    done(await takeBack(who, gone));
    done(await takeBack(who, addition));
    expect(await idsIn(who)).toEqual([]);
  });

  test("of a removal leaves the field of a collection that is gone empty, and says it", async () => {
    const who = await newPerson();
    const [kept, deleted] = [await make(who, "Kept"), await make(who, "Deleted")];
    const { printingId } = await magic(1);
    const [a, b] = [(await wish(who, { printingId, collectionId: kept })).ids[0]!, (await wish(who, { printingId, collectionId: deleted })).ids[0]!];
    const { changeId } = done(await wishes.remove(who, call({ wishIds: [a, b] })));
    done(await collections.remove(who, call({ collectionId: deleted })));
    expect(done(await takeBack(who, changeId)).data.notes).toEqual([{ kind: "collectionMissing" }]);
    expect((await listed(who)).items.map(({ wishId, collection }) => [wishId, collection?.collectionId ?? null])).toEqual([[b, null], [a, kept]]);
  });

  test("of a removal is refused when an import has joined the card with another one", async () => {
    const who = await newPerson();
    const added = { game: "magic" as const, code: "GO", name: "Goes", slug: "goes", released: "2020-01-01", cards: [{ number: "1", name: "Goes away", versions: { normal: 1, foil: 2 } }] };
    await addCards(added);
    const { printingId, variantId } = await version("GO 1", "foil");
    const [withVersion, any] = [(await wish(who, { printingId, variantId })).ids, (await wish(who, { printingId })).ids];
    const changes = [done(await wishes.remove(who, call({ wishIds: withVersion }))).changeId, done(await wishes.remove(who, call({ wishIds: any }))).changeId];
    await asOwner((owner) => owner.query("DELETE FROM catalog.printing_variant WHERE variant_id = $1", [variantId]));
    expect(await takeBack(who, changes[0]!)).toEqual(missing);
    await asOwner((owner) => owner.query("DELETE FROM catalog.printing WHERE printing_id = $1", [printingId]));
    expect(await takeBack(who, changes[1]!)).toEqual(missing);
  });

  test("of random changes in a random order gives back the list of the start", { timeout: 120_000 }, async () => {
    for (let seed = 1; seed <= 60; seed++) expect(await randomWishes(seed), `seed ${seed}`).toEqual([]);
  });
});

// ---------- change ----------

test("every field can be filled, changed and emptied, and the other copy keeps its own", async () => {
  const who = await newPerson();
  const { printingId, variantId } = await magic(7);
  const collectionId = await make(who, "Here");
  const { ids: [id, other] } = await wish(who, { printingId, copies: 2 });
  const untouched = await oneOf(who, other!);
  const change = async (input: object) => {
    done(await wishes.change(who, call({ wishId: id!, ...input } as never)));
    return oneOf(who, id!);
  };
  const [cents, dollars] = [{ amount: "7.10", currency: "EUR" }, { amount: "7.70", currency: "USD" }];
  const fields: [string, unknown, unknown, (seen: Awaited<ReturnType<typeof change>>) => unknown][] = [
    ["variantId", variantId, (await magic(7, "foil")).variantId, (seen) => seen.variantId], ["lang", "it", "ja", (seen) => seen.lang], ["condition", "NM", "PO", (seen) => seen.condition],
    ["limit", cents, dollars, (seen) => seen.limit?.typed ?? null], ["kind", "gift", "purchase", (seen) => seen.kind], ["paid", cents, { amount: "0.00", currency: "USD" }, (seen) => seen.paid?.typed ?? null],
    ["collectionId", collectionId, await make(who, "There"), (seen) => seen.collection?.collectionId ?? null], ["note", "First", "Second", (seen) => seen.note]];
  for (const [name, first, second, read] of fields) for (const value of [first, second]) expect(read(await change({ [name]: value })), name).toEqual(value);
  const full = await oneOf(who, id!);
  expect(await change({})).toEqual(full); // what is not sent stays as it is
  for (const [name, , , read] of fields) expect(read(await change({ [name]: null })), name).toBeNull();
  expect(await oneOf(who, id!)).toEqual({ ...untouched, wishId: id, copy: 1 });
  expect(await oneOf(who, other!)).toEqual(untouched);
});

test("another card takes away what is only of the old one", async () => {
  const who = await newPerson();
  const [card, next, elsewhere] = [await magic(1), await magic(2), await pokemon(1)];
  const [all, set] = [await make(who, "All"), await make(who, "Magic only", { kind: "game", game: "magic" })];
  const start = async (collectionId: string) => (await wish(who, { printingId: card.printingId, variantId: card.variantId, collectionId, note: "Mine" })).ids[0]!;
  const change = async (wishId: string, input: object) => wishes.change(who, call({ wishId, ...input } as never));

  const [a, b, c] = [await start(set), await start(set), await start(all)];
  done(await change(a, { printingId: next.printingId }));
  expect(await oneOf(who, a)).toMatchObject({ printing: { printingId: next.printingId }, variantId: null, collection: { collectionId: set }, note: "Mine" });
  done(await change(b, { printingId: elsewhere.printingId, variantId: elsewhere.variantId }));
  expect(await oneOf(who, b)).toMatchObject({ variantId: elsewhere.variantId, collection: null });
  done(await change(c, { printingId: elsewhere.printingId }));
  expect(await oneOf(who, c)).toMatchObject({ collection: { collectionId: all } });
  // The same card sent again is not another card.
  const d = await start(set);
  done(await change(d, { printingId: card.printingId, lang: "en" }));
  expect(await oneOf(who, d)).toMatchObject({ variantId: card.variantId, lang: "en" });
  expect(await change(d, { printingId: elsewhere.printingId, collectionId: set })).toEqual(refused("cardNotAccepted", { collectionId: set, name: "Magic only", limit: "game" }));
  expect(await change(c, { collectionId: set })).toEqual(refused("cardNotAccepted", { collectionId: set, name: "Magic only", limit: "game" }));
  expect(await change(d, { collectionId: await make(await newPerson(), "Hers") })).toEqual(refused("notFound"));
});

test("only a purchase keeps the price paid", async () => {
  const who = await newPerson();
  const { ids: [id] } = await wish(who, { printingId: (await magic(1)).printingId, paid: euro(3) });
  const paid = async (input: object) => {
    done(await wishes.change(who, call({ wishId: id!, ...input } as never)));
    const { kind, paid: price } = await oneOf(who, id!);
    return [kind, price?.typed.amount ?? null];
  };
  expect(await paid({ kind: "purchase" })).toEqual(["purchase", "3.00"]);
  expect(await paid({ kind: null })).toEqual([null, "3.00"]);
  expect(await paid({ kind: "trade" })).toEqual(["trade", null]);
  expect(await wishes.change(who, call({ wishId: id!, kind: "gift", paid: euro(1) }))).toMatchObject({ ok: false, error: { code: "invalidInput" } });
});

test("a notice stays until the person changes what the wish waits for", async () => {
  const who = await newPerson();
  const [card, foil, next] = [await magic(5), await magic(5, "foil"), await magic(4)];
  const collectionId = await make(who, "Anywhere");
  const reached = async () => {
    const { ids: [id] } = await wish(who, { printingId: card.printingId, variantId: card.variantId, limit: euro(5) });
    await check();
    expect((await noticeOf(id!)).price).toBe("5.00");
    return id!;
  };
  const kept = await reached();
  for (const input of [{ limit: euro(5) }, { lang: "it" }, { condition: "EX" }, { collectionId }, { note: "Still waiting" }, { kind: "purchase", paid: euro(4) }, { variantId: card.variantId }, { printingId: card.printingId }]) {
    done(await wishes.change(who, call({ wishId: kept, ...input } as never)));
    expect((await noticeOf(kept)).price, JSON.stringify(input)).toBe("5.00");
  }
  for (const input of [{ limit: euro(5.01) }, { limit: { amount: "5.00", currency: "USD" } }, { limit: null }, { variantId: foil.variantId }, { variantId: null }, { printingId: next.printingId }]) {
    const id = await reached();
    done(await wishes.change(who, call({ wishId: id, ...input } as never)));
    expect(await noticeOf(id), JSON.stringify(input)).toEqual({ on: null, price: null, read: false });
  }
});

test("the nightly check and a change at the same moment: only another limit takes the notice away", async () => {
  const who = await newPerson();
  const { printingId } = await magic(5);
  const during = async (input: object) => {
    const { ids: [id] } = await wish(who, { printingId, limit: euro(6) });
    done(await whileChecking(() => wishes.change(who, call({ wishId: id!, ...input } as never))));
    return (await noticeOf(id!)).price;
  };
  expect(await during({ note: "Not about the price" })).toBe("5.00");
  expect(await during({ limit: euro(4) })).toBeNull();
});

// ---------- what the other domains use ----------

test("many wishes in one press keep their order, and one more of the fifth becomes the sixth", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  const cards = await Promise.all(Array.from({ length: 30 }, async (_, i) => ({ printingId: (await magic(i + 1)).printingId, variantId: i % 2 ? (await magic(i + 1)).variantId : null })));
  const { printingId: old } = await pokemon(1);
  await wish(who, { printingId: old });
  const collectionId = await make(who, "Many");
  const ids = await withLock("test", who, (trx) => addMany(trx, who.userId, cards, collectionId));
  expect((await listed(who)).items.map(({ wishId, printing, variantId }) => [wishId, printing.printingId, variantId])).toEqual([
    ...cards.map(({ printingId, variantId }, i) => [ids[i], printingId, variantId]), [expect.any(String), old, null]]);
  expect((await listed(who)).items[0]!.collection!.collectionId).toBe(collectionId);
  const { data: { wishId } } = done(await wishes.oneMore(who, call({ wishId: ids[4]! })));
  expect((await idsIn(who)).slice(4, 6)).toEqual([ids[4], wishId]);
  expect(await withLock("test", who, (trx) => addMany(trx, who.userId, [], null))).toEqual([]);
  expect(await idsIn(other)).toEqual([]);

  await wish(other, { printingId: cards[0]!.printingId });
  const theirs = await wishesOf(db, self(who), sql`SELECT unnest(${[cards[0]!.printingId, cards[1]!.printingId]}::bigint[])`);
  expect(theirs).toEqual([{ wishId: ids[0], ...cards[0] }, { wishId: ids[1], ...cards[1] }]);

  const refuse = ((_: string, { reason }: { reason: string }) => { throw new Error(reason); }) as never;
  await expect(withLock("test", other, (trx) => removeAdded(trx, other.userId, ids, refuse))).rejects.toThrow("missing");
  await withLock("test", who, (trx) => removeAdded(trx, who.userId, ids, refuse));
  expect(await idsIn(who)).toHaveLength(2);
  expect(await idsIn(other)).toHaveLength(1);
});

test("I got it: an empty wish starts from the cheapest version and from the settings, a full one from what it says", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  const [card, foil] = [await magic(5), await magic(5, "foil")];
  const viewer: Viewer = { ...who, settings: { ...who.settings, defaultCardLang: "en", defaultCondition: "GD" } };
  const { ids: [empty] } = await wish(who, { printingId: card.printingId });
  expect(await wishStart(self(who), viewer, empty!)).toEqual({
    printingId: card.printingId, start: { variantId: card.variantId, lang: "en", condition: "GD", kind: null, price: null, collectionId: null, note: null }, limit: null });
  const collectionId = await make(who, "Goes here");
  const { ids: [full] } = await wish(who, {
    printingId: card.printingId, variantId: foil.variantId, lang: "ja", condition: "MT", limit: { amount: "22.00", currency: "USD" }, paid: { amount: "9.90", currency: "USD" }, collectionId, note: "Mine" });
  expect(await wishStart(self(who), viewer, full!)).toEqual({
    printingId: card.printingId, limit: "20.00",
    start: { variantId: foil.variantId, lang: "ja", condition: "MT", kind: "purchase", price: { amount: "9.90", currency: "USD" }, collectionId, note: "Mine" } });
  const { ids: [gift] } = await wish(who, { printingId: card.printingId, kind: "gift" });
  expect((await wishStart(self(who), viewer, gift!))!.start).toMatchObject({ kind: "gift", price: null });
  expect(await wishStart(self(other), other, full!)).toBeNull();
});

test("a wish becomes a copy once, only for its own card, and comes back as it was", async () => {
  const [who, other] = [await newPerson(), await newPerson()];
  const [card, foil, another] = [await magic(5), await magic(5, "foil"), await magic(6)];
  const { ids: [id] } = await wish(who, { printingId: card.printingId, limit: euro(6), note: "To find" });
  await check();
  const before = await rowsOf(who);
  const take = (viewer: Viewer, variantId: string) => withLock("test", viewer, (trx) => takeWish(trx, viewer.userId, id!, variantId));
  expect(await take(other, card.variantId)).toBeNull();
  expect(await take(who, another.variantId)).toBeNull();
  expect(await rowsOf(who)).toEqual(before);
  const [first, second] = await Promise.all([take(who, foil.variantId), take(who, foil.variantId)]);
  expect([first, second].filter(Boolean)).toHaveLength(1);
  expect(await rowsOf(who)).toEqual([]);
  const notes: unknown[] = [];
  await withLock("test", who, (trx) => putBackWishes(trx, who.userId, [(first ?? second)!], (note) => notes.push(note)));
  expect(notes).toEqual([]);
  expect(await rowsOf(who)).toEqual(before);
});
