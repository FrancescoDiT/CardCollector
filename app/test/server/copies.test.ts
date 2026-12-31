// Copies that come in and go out, with every refusal and every undo (WU-45). The history and the prices of the past days have files of their own.
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import * as catalogue from "@/server/catalogue/catalogue.ts";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import { fillPictures } from "@/server/images/fill.ts";
import type { Viewer } from "@/server/session.ts";
import * as wishes from "@/server/wishes/wishes.ts";
import { asOwner, version } from "./cards.ts";
import { customSet, make, put, takeAllOut, twoExpansions } from "./collections.help.ts";
import { add, ago, counted, file, input, movementRows, takeBack } from "./copies.help.ts";
import { randomDays } from "./copies.random.ts";
import { anna, call, done, newPerson, own, refused } from "./help.ts";
import { expectBack, tablesOf } from "./tables.ts";
import { euro, wish } from "./wishes.help.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

let magic: Awaited<ReturnType<typeof twoExpansions>>["magic"];
let pokemon: Awaited<ReturnType<typeof twoExpansions>>["pokemon"];
let who: Viewer;
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});
beforeEach(async () => {
  who = await newPerson();
  vi.mocked(fillPictures).mockClear();
});

const missing = refused("undoRefused", { reason: "missing", copies: null, collections: [] });
const nothingSaid = { ok: true, data: { notes: [] }, changeId: null };
/** The same call is refused in this way, and leaves every table as it was. */
async function expectRefused(work: () => Promise<unknown>, answer: object) {
  const before = await tablesOf(who);
  expect(await work()).toEqual(answer);
  expect(await tablesOf(who)).toEqual(before);
}
const remove = (holdingId: string, quantity = 1, day: string | null = null) => copies.remove(who, call({ holdingId, quantity, kind: "sale", day }));
const cancel = (movementId: string) => copies.cancelMovement(who, call({ movementId }));
const movementsOf = async (holdingId: string) =>
  (await sql<{ id: string }>`SELECT movement_id::text AS id FROM portfolio.movement WHERE holding_id = ${holdingId} ORDER BY movement_id`.execute(db)).rows.map(({ id }) => id);

// ---------- the forms ----------

describe("the form", () => {
  test("has the card, its versions as on every screen, the owned copies and the collections that take it", async () => {
    const { printingId, variantId } = await version("LOB-005", "first");
    const unlimited = await version("LOB-005", "unlimited");
    await own(who, variantId, 2);
    await own(who, unlimited.variantId, 1, { lang: "en", condition: "EX" });
    await make(who, "Only Magic", { kind: "game", game: "magic" });
    const [every, same] = [await make(who, "zebra"), await make(who, "All of them", { kind: "game", game: "yugioh" })];
    await asOwner((owner) => owner.query("UPDATE catalog.printing_i18n SET image_small_url = 'https://example.org/' || lang_code WHERE printing_id = $1", [printingId]));
    const { versions, printing, ...rest } = done(await copies.form(who, { printingId })).data;
    expect(printing).toMatchObject({ printingId, name: { text: "Dark Magician", lang: "en" }, picture: { lang: "en" }, set: { releasedOn: "2002-03-08" } });
    expect(rest).toEqual({
      otherName: { text: "Mago Nero", lang: "it" }, pictures: ["en", "it"], owned: 3, start: { lang: who.settings.defaultCardLang, condition: who.settings.defaultCondition },
      collections: [{ collectionId: same, name: "All of them", hue: 10 }, { collectionId: every, name: "zebra", hue: 10 }],
    });
    expect(versions.map(({ variantId: id, price }) => [id, price])).toEqual([[variantId, "350.00"], [unlimited.variantId, "40.00"]]);
  });

  test("keeps the order of the versions of the catalogue, and says nothing of a name that is the same", async () => {
    const { printingId } = await version("BS 4", "holo unlimited");
    const { versions, otherName, pictures, collections, owned } = done(await copies.form(who, { printingId })).data;
    expect(versions).toEqual(done(await catalogue.versions(who, { printingId })).data.versions);
    expect([versions.length, otherName, pictures, collections, owned]).toEqual([4, null, [], [], 0]);
  });

  test("is not there for a card without a version", async () => {
    const { rows: [card] } = await sql<{ id: string }>`SELECT printing_id::text AS id FROM catalog.printing WHERE collector_number = 'MRD-999'`.execute(db);
    expect(await copies.form(who, { printingId: card!.id })).toEqual(refused("notFound"));
  });

  test("of a wish starts from what the wish says", async () => {
    const [card, cheap] = [await magic(5, "foil"), await magic(5)];
    const collectionId = await make(who, "Wanted", { kind: "game", game: "magic" });
    const everything = { variantId: card.variantId, lang: "de", condition: "EX", kind: "purchase", paid: euro(3), limit: euro(9), collectionId, note: "Ask first" } as const;
    const { ids: [full] } = await wish(who, { printingId: card.printingId, ...everything });
    const { ids: [empty] } = await wish(who, { printingId: card.printingId });
    const { start, limit, ...form } = done(await copies.wishForm(who, { wishId: full! })).data;
    expect(start).toEqual({ variantId: card.variantId, lang: "de", condition: "EX", kind: "purchase", price: euro(3), collectionId, note: "Ask first" });
    expect(limit).toBe("9.00");
    const { start: _, ...same } = done(await copies.form(who, { printingId: card.printingId })).data;
    expect(form).toEqual(same);
    expect(done(await copies.wishForm(who, { wishId: empty! })).data).toMatchObject({
      start: { variantId: cheap.variantId, lang: who.settings.defaultCardLang, condition: who.settings.defaultCondition, kind: null, price: null, collectionId: null, note: null }, limit: null });
    // The collection does not take the card any more
    done(await collections.update(who, call({ collectionId, completes: { kind: "set", setId: (await pokemon(1)).setId } })));
    expect(done(await copies.wishForm(who, { wishId: full! })).data.start.collectionId).toBeNull();
    // Of another person, and already used
    expect(await copies.wishForm(anna, { wishId: full! })).toEqual(refused("notFound"));
    await add(who, card.variantId, { wishId: full! });
    expect(await copies.wishForm(who, { wishId: full! })).toEqual(refused("notFound"));
  });
});

// ---------- copies that come in ----------

describe("an addition", () => {
  test("makes the kind of copy once, and uses it again also when it is empty", async () => {
    const { variantId } = await magic(1);
    const first = await add(who, variantId, { quantity: 2, kind: "purchase", price: { amount: "3.50", currency: "USD" }, note: "From a shop", day: ago(40) });
    expect(first.waitingFrom).toBe(ago(40));
    expect((await tablesOf(who)).movement).toEqual([expect.objectContaining({ delta: 2, kind: "purchase", occurred_on: ago(40), unit_price: 3.5, currency: "USD", note: "From a shop", import_batch_id: null })]);
    const second = await add(who, variantId);
    expect([second.holdingId, await counted(first.holdingId)]).toEqual([first.holdingId, { quantity: 3, allocated: 0 }]);
    for (const other of [{ lang: "en" }, { condition: "EX" }] as const) expect((await add(who, variantId, other)).holdingId).not.toBe(first.holdingId);
    done(await remove(first.holdingId, 3));
    expect((await add(who, variantId)).holdingId).toBe(first.holdingId);
    expect((await tablesOf(who)).holding).toHaveLength(3);
  });

  test("without a price stays without one, and without a day is of today", async () => {
    await add(who, (await magic(1)).variantId, { kind: "purchase" });
    expect((await tablesOf(who)).movement).toEqual([expect.objectContaining({ unit_price: null, currency: null, note: null, occurred_on: ago(0) })]);
    expect(fillPictures).toHaveBeenCalledTimes(1);
  });

  test("is refused as a whole", async () => {
    const [wizard, beast] = [await magic(2), await pokemon(2)];
    const { ids: [wishId] } = await wish(who, { printingId: wizard.printingId });
    const limits = {
      game: await make(who, "Beasts", { kind: "game", game: "pokemon" }), set: await make(who, "Pocket", { kind: "set", setId: beast.setId }),
      customSet: await make(who, "List", { kind: "customSet", customSetId: await customSet(who, "One", [beast.printingId]) }),
    };
    const names = { game: "Beasts", set: "Pocket", customSet: "List" };
    for (const limit of ["game", "set", "customSet"] as const) {
      const collectionId = limits[limit];
      await expectRefused(() => copies.add(who, call(input(wizard.variantId, { collectionId, wishId }))), refused("cardNotAccepted", { collectionId, name: names[limit], limit }));
    }
    const collectionId = await make(who, "All");
    await expectRefused(() => copies.add(who, call(input(wizard.variantId, { collectionId, wishId, day: ago(-1) }))), refused("futureDate"));
    await expectRefused(() => copies.add(who, call(input("999999999", { collectionId }))), refused("notFound"));
    await expectRefused(() => copies.add(who, call(input(beast.variantId, { wishId }))), refused("wishGone")); // the wish is for another card
    await expectRefused(() => copies.add(who, call(input(wizard.variantId, { price: euro(1) }))), refused("invalidInput", { issues: [{ path: "price", issue: "custom" }] }));
    await expectRefused(() => copies.add(who, call(input(wizard.variantId, { quantity: 2, wishId }))), refused("invalidInput", { issues: [{ path: "quantity", issue: "custom" }] }));
    expect(fillPictures).not.toHaveBeenCalled();
    await add(who, wizard.variantId, { collectionId, wishId });
    expect((await tablesOf(who)).wishlist_item).toEqual([]);
  });

  test("sent twice, or for one wish from two windows, adds one copy", async () => {
    const { variantId, printingId } = await magic(3);
    const collectionId = await make(who, "All");
    const again = call(input(variantId, { collectionId }));
    const [one, two] = await Promise.all([copies.add(who, again), copies.add(who, again)]);
    expect(one).toEqual(two);
    const { holdingId } = done(one).data;
    expect(await counted(holdingId)).toEqual({ quantity: 1, allocated: 1 });
    const { ids: [wishId] } = await wish(who, { printingId });
    const answers = await Promise.all([1, 2].map(() => copies.add(who, call(input(variantId, { wishId })))));
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    expect(answers.find(({ ok }) => !ok)).toEqual(refused("wishGone"));
    expect(await counted(holdingId)).toEqual({ quantity: 2, allocated: 1 });
  });
});

describe("the undo of an addition", () => {
  test("takes these copies out of the collection and no other one, in both orders", async () => {
    const [{ variantId }, other] = [await magic(4), await magic(6)];
    const collectionId = await make(who, "All");
    const holdingId = await own(who, variantId, 2);
    await put(who, collectionId, await own(who, other.variantId));
    for (const order of [[0, 1], [1, 0]] as const) {
      const before = await tablesOf(who);
      const changes = [(await add(who, variantId, { collectionId })).changeId, (await put(who, collectionId, [holdingId, 2])).changeId];
      expect(await counted(holdingId)).toEqual({ quantity: 3, allocated: 3 });
      for (const i of order) expect(await takeBack(who, changes[i]!)).toEqual(nothingSaid);
      expectBack(await tablesOf(who), before);
    }
  });

  test("brings the wish back with its number, and says when its collection is gone", async () => {
    const { variantId, printingId } = await magic(7);
    const collectionId = await make(who, "For now");
    const { ids: [wishId], changeId: wished } = await wish(who, { printingId, collectionId, limit: euro(4), note: "Soon" });
    const before = await tablesOf(who);
    const { changeId } = await add(who, variantId, { wishId });
    expect(await takeBack(who, changeId)).toEqual(nothingSaid);
    expectBack(await tablesOf(who), before);

    const second = await add(who, variantId, { wishId, collectionId });
    done(await collections.remove(who, call({ collectionId })));
    expect(await takeBack(who, second.changeId)).toEqual({ ok: true, data: { notes: [{ kind: "collectionMissing" }] }, changeId: null });
    expect((await tablesOf(who)).wishlist_item).toEqual([{ ...before.wishlist_item![0], collection_id: null }]);

    // The addition of the wish was taken back while the wish was a copy, so nothing comes back
    const third = await add(who, variantId, { wishId });
    expect(await takeBack(who, wished)).toEqual(missing);
    expect(await takeBack(who, third.changeId)).toEqual(nothingSaid);
    expect(await takeBack(who, wished)).toEqual(nothingSaid);
    expect((await wishes.list(who, {}))).toMatchObject({ data: { total: 0 } });
  });

  test("is refused when the copies are elsewhere, and changes nothing", async () => {
    const { variantId } = await magic(8);
    const [collectionId, other, third] = [await make(who, "First"), await make(who, "Second"), await make(who, "Another")];
    const { changeId, holdingId } = await add(who, variantId, { quantity: 3, collectionId });
    await takeAllOut(who, collectionId, holdingId);
    await put(who, other, [holdingId, 1]);
    await put(who, third, [holdingId, 1]);
    await expectRefused(() => takeBack(who, changeId), refused("undoRefused", {
      reason: "copiesAssigned", copies: 2, collections: [{ collectionId: third, name: "Another" }, { collectionId: other, name: "Second" }] }));

    await takeAllOut(who, other, holdingId);
    await takeAllOut(who, third, holdingId);
    const sold = done(await remove(holdingId, 2)).changeId;
    await expectRefused(() => takeBack(who, changeId), refused("undoRefused", { reason: "copiesGone", copies: 2, collections: [] }));
    done(await takeBack(who, sold));
    done(await takeBack(who, changeId));
    expect(await counted(holdingId)).toEqual({ quantity: 0, allocated: 0 });
  });

  test("puts the copies back in their pocket when the rest is refused", async () => {
    const { variantId } = await magic(9);
    const collectionId = await make(who, "Pockets");
    const { changeId, holdingId } = await add(who, variantId, { quantity: 2, collectionId });
    done(await collections.takeOut(who, call({ collectionId, cards: [{ holdingId, quantity: 1 }] })));
    done(await remove(holdingId, 1));
    // One is still inside and would leave, the other one was sold
    await expectRefused(() => takeBack(who, changeId), refused("undoRefused", { reason: "copiesGone", copies: 1, collections: [] }));
    expect((await tablesOf(who)).binder_pocket).toHaveLength(1);
  });

  test("waits for a movement that was cancelled from the history", async () => {
    const before = await tablesOf(who);
    const { changeId, movementId } = await add(who, (await magic(10)).variantId);
    const cancelled = done(await cancel(movementId)).changeId;
    await expectRefused(() => takeBack(who, changeId), missing);
    done(await takeBack(who, cancelled));
    expect(await takeBack(who, changeId)).toEqual(nothingSaid);
    expectBack(await tablesOf(who), before);
  });

  test("goes on without a collection that was deleted", async () => {
    const collectionId = await make(who, "Not for long");
    const { changeId, holdingId } = await add(who, (await magic(11)).variantId, { collectionId });
    done(await collections.remove(who, call({ collectionId })));
    expect(await takeBack(who, changeId)).toEqual(nothingSaid);
    expect(await counted(holdingId)).toEqual({ quantity: 0, allocated: 0 });
  });

  test("is refused when the card of the wish is not in the catalogue any more", async () => {
    const { printingId, variantId } = await magic(12);
    const { rows: [invented] } = await asOwner((owner) => owner.query<{ id: string }>("INSERT INTO catalog.printing_variant (printing_id, finish, detail) VALUES ($1, 'normal', 'invented') RETURNING variant_id AS id", [printingId]));
    const { ids: [wishId] } = await wish(who, { printingId, variantId: invented!.id });
    const { changeId } = await add(who, variantId, { wishId });
    await asOwner((owner) => owner.query("DELETE FROM catalog.printing_variant WHERE variant_id = $1", [invented!.id]));
    await expectRefused(() => takeBack(who, changeId), missing);
  });
});

// ---------- copies that go out ----------

describe("a removal", () => {
  test("can take what was there on that day and later, and what is free today", async () => {
    const { variantId } = await magic(13);
    const holdingId = await own(who, variantId, 2, { daysAgo: 30 });
    await own(who, variantId, 3, { daysAgo: 10 });
    await own(who, variantId, -1, { daysAgo: 5, kind: "sale" });
    const collectionId = await make(who, "All");
    await put(who, collectionId, [holdingId, 1]);
    const available = async (day: string | null) => done(await copies.available(who, { holdingId, day })).data;
    expect(await Promise.all([ago(40), ago(30), ago(11), ago(10), ago(0), null].map(available))).toEqual([0, 2, 2, 3, 3, 3].map((n) => ({ free: 3, available: n })));

    await expectRefused(() => remove(holdingId, 3, ago(20)), refused("notEnoughOnDay", { day: ago(20), available: 2 }));
    await expectRefused(() => remove(holdingId, 5), refused("notEnoughOnDay", { day: ago(0), available: 3 }));
    await expectRefused(() => remove(holdingId, 4), refused("notEnoughFree", { free: 3, owned: 4, collections: [{ collectionId, name: "All", copies: 1 }] }));
    await expectRefused(() => remove(holdingId, 1, ago(-1)), refused("futureDate"));
    await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1 WHERE user_id = ${who.userId}`.execute(db);
    const before = await tablesOf(who);
    const gone = done(await copies.remove(who, call({ holdingId, quantity: 2, kind: "trade", day: ago(20) })));
    expect(gone.data.waitingFrom).toBe(ago(20));
    expect((await tablesOf(who)).movement!.find(({ movement_id }) => String(movement_id) === gone.data.movementId)).toMatchObject({ delta: -2, kind: "trade", occurred_on: ago(20), unit_price: null });
    expect(await takeBack(who, gone.changeId)).toEqual(nothingSaid);
    expectBack(await tablesOf(who), before);
  });

  test("of the last copy from two windows happens once", async () => {
    const holdingId = await own(who, (await magic(14)).variantId, 1);
    const answers = await Promise.all([remove(holdingId), remove(holdingId)]);
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    expect(answers.find(({ ok }) => !ok)).toEqual(refused("notEnoughOnDay", { day: ago(0), available: 0 }));
  });

  test("on every day of a random history as many copies can leave as the window says", async () => {
    for (let seed = 1; seed <= 6; seed++) expect(await randomDays(seed), `seed ${seed}`).toEqual([]);
  });

  test("cancelled from the history has nothing to take back", async () => {
    const holdingId = await own(who, (await magic(15)).variantId, 1);
    const { data: { movementId }, changeId } = done(await remove(holdingId));
    done(await cancel(movementId));
    await expectRefused(() => takeBack(who, changeId), missing);
  });
});

// ---------- cancelled from the history ----------

describe("a cancelled movement", () => {
  test("comes back as it was, with its number and its moment", async () => {
    const { variantId } = await magic(16);
    await add(who, variantId, { kind: "purchase", price: euro(2), note: "First", day: ago(3) });
    await add(who, variantId);
    const [rows, before] = [await movementRows(who), await tablesOf(who)];
    const { data, changeId } = done(await cancel((await movementsOf(String(before.holding![0]!.holding_id)))[0]!));
    expect([data.waitingFrom, (await movementRows(who)).length]).toEqual([ago(3), 1]);
    expect(await takeBack(who, changeId)).toEqual(nothingSaid);
    expect(await movementRows(who)).toEqual(rows);
    expectBack(await tablesOf(who), before);
  });

  test("is refused when its copies left later, or are in a collection", async () => {
    const { variantId } = await magic(17);
    const holdingId = await own(who, variantId, 2, { daysAgo: 30 });
    await own(who, variantId, 1, { daysAgo: 20 });
    await own(who, variantId, -2, { daysAgo: 10, kind: "sale" });
    await own(who, variantId, 4, { daysAgo: 5 });
    const [first, second, , last] = await movementsOf(holdingId);
    await expectRefused(() => cancel(first!), refused("leftLater", { day: ago(10) }));
    const [one, two] = [await make(who, "One"), await make(who, "Two")];
    await put(who, two, [holdingId, 2]);
    await put(who, one, [holdingId, 1]);
    await expectRefused(() => cancel(last!), refused("copiesAssigned", { copies: 2, collections: [{ collectionId: one, name: "One", copies: 1 }, { collectionId: two, name: "Two", copies: 2 }] }));
    done(await cancel(second!));
  });

  test("of copies that had left comes back only while they are free", async () => {
    const holdingId = await own(who, (await magic(18)).variantId, 3, { daysAgo: 9 });
    const { data: { movementId } } = done(await remove(holdingId, 2, ago(4)));
    const { changeId } = done(await cancel(movementId));
    const collectionId = await make(who, "All");
    await put(who, collectionId, [holdingId, 2]);
    await expectRefused(() => takeBack(who, changeId), refused("undoRefused", { reason: "copiesAssigned", copies: 1, collections: [{ collectionId, name: "All" }] }));
    await takeAllOut(who, collectionId, holdingId);
    const later = done(await remove(holdingId, 3, ago(2))).changeId;
    await expectRefused(() => takeBack(who, changeId), refused("undoRefused", { reason: "copiesGone", copies: 2, collections: [] }));
    done(await takeBack(who, later));
    expect(await takeBack(who, changeId)).toEqual(nothingSaid);
    expect(await counted(holdingId)).toEqual({ quantity: 1, allocated: 0 });
  });

  test("does not come back without its file, or without its kind of copy", async () => {
    const { importId, holdings: [holdingId] } = await file(who, [(await magic(19)).variantId, 1], [(await magic(20)).variantId, 1]);
    const { changeId } = done(await cancel((await movementsOf(holdingId!))[0]!));
    const cancelled = done(await copies.cancelImport(who, call({ importId })));
    await expectRefused(() => takeBack(who, changeId), missing);
    done(await takeBack(who, cancelled.changeId));
    done(await takeBack(who, changeId));

    // An import of the catalogue has joined the card with another one
    const { movementId, holdingId: joined } = await add(who, (await magic(21)).variantId);
    const second = done(await cancel(movementId)).changeId;
    await sql`DELETE FROM portfolio.holding WHERE holding_id = ${joined}`.execute(db);
    await expectRefused(() => takeBack(who, second), missing);
  });
});

describe("a cancelled file", () => {
  test("goes away and comes back with all its rows, except the one cancelled alone", async () => {
    const cards = await Promise.all([1, 2, 3].map((n) => pokemon(n)));
    await own(who, cards[0]!.variantId, 1);
    const { importId, holdings } = await file(who, [cards[0]!.variantId, 2, 50], [cards[0]!.variantId, 1, 3], [cards[1]!.variantId, 4, 7], [cards[2]!.variantId, 1]);
    done(await cancel((await movementsOf(holdings[2]!))[0]!));
    const [rows, before] = [await movementRows(who), await tablesOf(who)];
    const { data, changeId } = done(await copies.cancelImport(who, call({ importId })));
    expect(data).toEqual({ copies: 7, waitingFrom: ago(50) });
    const now = await tablesOf(who);
    expect([now.import_batch, now.movement!.length, now.holding!.map(({ quantity }) => quantity).sort()]).toEqual([[], 1, [0, 0, 1]]);
    expect(await takeBack(who, changeId)).toEqual(nothingSaid);
    expect(await movementRows(who)).toEqual(rows);
    expectBack(await tablesOf(who), before);
  });

  test("is refused with the cards that stop it, the ones with more copies first", async () => {
    const [free, assigned, left, both] = await Promise.all([1, 2, 3, 4].map((n) => pokemon(n)));
    const rows = [free!, assigned!, left!, both!].map(({ variantId }): [string, number, number] => [variantId, 4, 20]);
    const { importId, holdings } = await file(who, ...rows);
    await own(who, assigned!.variantId, 1);
    const collectionId = await make(who, "All");
    await put(who, collectionId, [holdings[1]!, 3], [holdings[3]!, 1]);
    done(await remove(holdings[2]!, 1, ago(10)));
    done(await remove(holdings[3]!, 3, ago(5)));
    const card = ({ printingId }: { printingId: string }, n: number) => ({ printingId, name: { text: `Beast ${"ahov"[n - 1]} ${n}`, lang: "en" }, code: `PP ${n}`, lang: "it", condition: "NM" });
    await expectRefused(() => copies.cancelImport(who, call({ importId })), refused("importInUse", {
      cards: [{ ...card(both!, 4), reason: "leftLater", copies: 3 }, { ...card(assigned!, 2), reason: "assigned", copies: 2 }, { ...card(left!, 3), reason: "leftLater", copies: 1 }], total: 3 }));
  });

  test("names at most twenty of the cards that stop it", async () => {
    const cards = await Promise.all(Array.from({ length: 23 }, (_, i) => magic(i + 1, "foil")));
    const { importId, holdings } = await file(who, ...cards.map(({ variantId }, i): [string, number] => [variantId, i + 1]));
    const collectionId = await make(who, "All");
    done(await collections.putIn(who, call({ collectionId, cards: holdings.map((holdingId) => ({ holdingId, quantity: 1 })) })));
    const answer = await copies.cancelImport(who, call({ importId }));
    expect(answer).toMatchObject(refused("importInUse", { total: 23 }));
    expect((answer as unknown as { error: { details: { cards: object[] } } }).error.details.cards).toHaveLength(20);
  });

  test("does not come back when one of its kinds of copy is not there any more", async () => {
    const { importId, holdings } = await file(who, [(await pokemon(5)).variantId, 1], [(await pokemon(6)).variantId, 1]);
    const { changeId } = done(await copies.cancelImport(who, call({ importId })));
    await sql`DELETE FROM portfolio.holding WHERE holding_id = ${holdings[0]!}`.execute(db);
    await expectRefused(() => takeBack(who, changeId), missing);
  });
});
