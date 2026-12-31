// What people have when a source joins two cards or takes one away (04, import rule 1, and WU-08, step 9), with the merges of Magic.
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { movesOf } from "@/jobs/catalogue/magic/leads.ts";
import { undo } from "@/server/changes/changes.ts";
import { putIn, takeOut } from "@/server/collections/collections.ts";
import { cancelImport } from "@/server/copies/copies.ts";
import { remove as removeSet, update as changeSet } from "@/server/custom-sets/custom-sets.ts";
import { db, sql } from "@/server/db.ts";
import { putAway } from "@/server/places/places.ts";
import type { Viewer } from "@/server/session.ts";
import { leaveOut } from "@/server/trades/trades.ts";
import { remove as removeWishes, removeAlert } from "@/server/wishes/wishes.ts";
import { asOwner, withoutCards } from "../../server/cards.ts";
import { file } from "../../server/copies.help.ts";
import { call, done, gone, mario, own } from "../../server/help.ts";
import { newPerson } from "../prices/people.ts";
import { copies, deleted, importAnswers, italian, merged, printings, row, versionId, versions } from "./magic/answers.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
beforeEach(withoutCards);
afterAll(() => vi.unstubAllGlobals());

const both = (code: string, number: string, name: string) => [row(code, number, name), italian(code, number, name, `${name} in italiano`)];
/** `aaa 1` is the card that goes and `bbb 5` the one that stays. The others only have a place. */
const ROWS = [...both("aaa", "1", "Card"), ...both("bbb", "5", "Card"), ...both("aaa", "2", "Before"), ...both("aaa", "3", "After")];
const ITALIAN = merged("aaa-1-it", "bbb-5-it");
const WHOLE = [merged("aaa-1-en", "bbb-5-en"), ITALIAN];
const run = async (migrations = WHOLE, rows = ROWS) => (await importAnswers({ rows, migrations })).migrations!;
const idOf = async (at: string) => (await printings()).find((one) => one.at === at)!.id;

const one = async (query: ReturnType<typeof sql<{ id: string }>>) => (await query.execute(db)).rows[0]!.id;
async function collection({ userId }: Viewer, holdings: [id: string, copies?: number][], completes: { set?: string; customSet?: string } = {}): Promise<string> {
  const id = await one(sql`
    INSERT INTO portfolio.collection (user_id, name, game_id, followed_set_id, custom_set_id)
    SELECT ${userId}, ${crypto.randomUUID()}, CASE WHEN ${completes.customSet ?? null}::bigint IS NULL THEN g.game_id END, (SELECT set_id FROM catalog.card_set WHERE code = ${completes.set ?? null}), ${completes.customSet ?? null}
      FROM catalog.game g WHERE g.code = 'magic' RETURNING collection_id::text AS id`);
  for (const [holding, count = 1] of holdings) await sql`INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity) VALUES (${id}, ${holding}, ${count})`.execute(db);
  return id;
}
/** A pocket for each version, in this order. */
const pockets = async (id: string, variants: string[]) => {
  await sql`DELETE FROM portfolio.binder_pocket WHERE collection_id = ${id}`.execute(db);
  await sql`INSERT INTO portfolio.binder_pocket (collection_id, page, pocket, variant_id) SELECT ${id}, 1, at, variant FROM unnest(${variants}::bigint[]) WITH ORDINALITY AS v (variant, at)`.execute(db);
};
const pocketsOf = async (id: string) =>
  (await sql<{ line: string }>`
    SELECT concat_ws(' ', b.pocket, s.code, p.collector_number) AS line FROM portfolio.binder_pocket b JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
      JOIN catalog.card_set s USING (set_id) WHERE b.collection_id = ${id} ORDER BY b.page, b.pocket`.execute(db)).rows.map(({ line }) => line);
const itemsOf = async (id: string) => (await sql<{ count: number }>`SELECT quantity AS count FROM portfolio.collection_item WHERE collection_id = ${id} ORDER BY holding_id`.execute(db)).rows.map(({ count }) => count);

async function customSet({ userId }: Viewer, ...list: string[]): Promise<string> {
  const id = await one(sql`INSERT INTO portfolio.custom_set (user_id, name) VALUES (${userId}, ${crypto.randomUUID()}) RETURNING custom_set_id::text AS id`);
  for (const [i, at] of list.entries()) await sql`INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position) VALUES (${id}, ${await idOf(at)}, ${i + 1})`.execute(db);
  return id;
}
const listOf = async (id: string) =>
  (await sql<{ line: string }>`
    SELECT concat_ws(' ', l.position, s.code, p.collector_number) AS line FROM portfolio.custom_set_card l JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set s USING (set_id)
     WHERE l.custom_set_id = ${id} ORDER BY l.position, s.code`.execute(db)).rows.map(({ line }) => line);

test("which cards follow the ids", () => {
  const refs = [{ id: "en", printingId: "1", lang: "en" }, { id: "it", printingId: "1", lang: "it" }];
  const of = (fates: Record<string, { to: string } | "gone" | "waits">, all = refs) => movesOf(all, new Map(Object.entries(fates)));
  expect(of({ it: { to: "2" } })).toEqual({ merges: [{ from: "1", to: "2", lang: "it" }], left: [] });
  expect(of({ it: { to: "2" }, en: { to: "2" } })).toEqual({ merges: [{ from: "1", to: "2", lang: null }], left: ["1"] });
  // Each language to another card: what has no language follows the English one.
  expect(of({ it: { to: "2" }, en: { to: "3" } })).toEqual({ merges: [{ from: "1", to: "3", lang: "en" }, { from: "1", to: "2", lang: "it" }, { from: "1", to: "3", lang: null }], left: ["1"] });
  expect(of({ it: { to: "2" }, en: "gone" })).toEqual({ merges: [{ from: "1", to: "2", lang: null }], left: ["1"] });
  expect(of({ it: { to: "2" }, en: "waits" })).toEqual({ merges: [{ from: "1", to: "2", lang: "it" }], left: ["1"] });
  expect(of({ it: "gone", en: "gone" })).toEqual({ merges: [], left: ["1"] });
  expect(of({ it: { to: "1" } })).toEqual({ merges: [], left: [] }); // it already leads there
  expect(of({ it: { to: "2" } }, [...refs, { id: "it2", printingId: "1", lang: "it" }])).toEqual({ merges: [], left: [] }); // another good id of the same language
});

test("a card that goes in both languages takes everything with it, and keeps its pocket", async () => {
  await run([]);
  const [before, old, after, stays] = [await versionId("aaa", "2"), await versionId("aaa", "1"), await versionId("aaa", "3"), await versionId("bbb", "5")];
  const binder = await collection(mario, [[await own(mario, before)], [await own(mario, old, 2), 2], [await own(mario, old, 1, { lang: "en" })], [await own(mario, after)]]);
  await pockets(binder, [before, old, after]);
  const list = await customSet(mario, "aaa 2", "aaa 1", "aaa 3");
  const already = await customSet(mario, "aaa 1", "bbb 5");
  for (const lang of ["it", "en", null]) await sql`INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id, lang_code) VALUES (${mario.userId}, ${await idOf("aaa 1")}, ${lang && old}, ${lang})`.execute(db);
  await sql`
    INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency)
    VALUES (${mario.userId}, ${old}, 'above', 1, 'EUR'), (${mario.userId}, ${old}, 'below', 2, 'EUR'), (${mario.userId}, ${stays}, 'below', 3, 'EUR')`.execute(db);
  await sql`INSERT INTO portfolio.trade_exclusion (user_id, variant_id) VALUES (${mario.userId}, ${old}), (${mario.userId}, ${stays})`.execute(db);

  const { status, stats } = await run();
  expect(status).toBe("ok");
  expect(stats).toMatchObject({ people_moved: 1, copies_moved: 3, holdings_joined: 0, wishes_moved: 3, alerts_moved: 1, exclusions_moved: 0, custom_sets_changed: 2, ids_merged: 2, printings_retired: 1, versions_added: [] });
  expect(await copies(mario.userId)).toEqual(["aaa 2 normal it 1", "aaa 3 normal it 1", "bbb 5 normal en 1", "bbb 5 normal it 2"]);
  expect(await pocketsOf(binder)).toEqual(["1 aaa 2", "2 bbb 5", "3 aaa 3"]);
  expect([await listOf(list), await listOf(already)]).toEqual([["1 aaa 2", "2 bbb 5", "3 aaa 3"], ["2 bbb 5"]]);
  const { rows: wishes } = await sql`SELECT lang_code AS lang, printing_id::text AS printing, variant_id::text AS variant FROM portfolio.wishlist_item ORDER BY wishlist_item_id`.execute(db);
  const printing = await idOf("bbb 5");
  expect(wishes).toEqual([{ lang: "it", printing, variant: stays }, { lang: "en", printing, variant: stays }, { lang: null, printing, variant: null }]);
  const { rows: alerts } = await sql`SELECT variant_id::text AS variant, direction, threshold::float AS limit FROM portfolio.price_alert ORDER BY direction`.execute(db);
  expect(alerts).toEqual([{ variant: stays, direction: "above", limit: 1 }, { variant: stays, direction: "below", limit: 3 }]);
  expect((await sql`SELECT variant_id::text AS id FROM portfolio.trade_exclusion`.execute(db)).rows).toEqual([{ id: stays }]);
  expect((await printings()).filter(({ retired }) => retired)).toMatchObject([{ at: "aaa 1", ids: [] }]);

  expect((await run()).stats).toMatchObject({ people_moved: 0, ids_merged: 0, printings_retired: 0 });
});

test("when only the Italian card goes, the English copies and what has no language stay", async () => {
  await run([]);
  const old = await versionId("aaa", "1");
  const [it, en] = [await own(mario, old), await own(mario, old, 1, { lang: "en" })];
  const binder = await collection(mario, [[it], [en]]);
  await pockets(binder, [old]);
  const [ofIt, ofBoth, ofNobody] = [await customSet(mario, "aaa 1"), await customSet(mario, "aaa 1"), await customSet(mario, "aaa 1")];
  await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT unnest(${[it, en]}::bigint[]), 2, 'pack'`.execute(db);
  await collection(mario, [[it]], { customSet: ofIt });
  await collection(mario, [[it]], { customSet: ofBoth });
  await collection(mario, [[en]], { customSet: ofBoth });
  await sql`INSERT INTO portfolio.trade_exclusion (user_id, variant_id) VALUES (${mario.userId}, ${old})`.execute(db);
  await sql`INSERT INTO portfolio.wishlist_item (user_id, printing_id) VALUES (${mario.userId}, ${await idOf("aaa 1")})`.execute(db);

  const { stats } = await run([ITALIAN]);
  expect(stats).toMatchObject({ copies_moved: 3, wishes_moved: 0, exclusions_moved: 0, custom_sets_changed: 2, ids_merged: 1, printings_retired: 0 });
  expect(await copies(mario.userId)).toEqual(["aaa 1 normal en 3", "bbb 5 normal it 3"]);
  expect(await pocketsOf(binder)).toEqual(["1 aaa 1", "2 bbb 5"]);
  // The list that both complete keeps both cards.
  expect([await listOf(ofIt), await listOf(ofBoth), await listOf(ofNobody)]).toEqual([["1 bbb 5"], ["1 aaa 1", "1 bbb 5"], ["1 aaa 1"]]);
});

test("two records that become one keep their movements, collections, photos and place", async () => {
  await run([]);
  const [old, stays, after] = [await versionId("aaa", "1"), await versionId("bbb", "5"), await versionId("aaa", "3")];
  const [mine, other] = [await own(mario, old, 3, { daysAgo: 9 }), await own(mario, stays, 1, { daysAgo: 5 })];
  await sql`
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency, note)
    VALUES (${mine}, -3, 'sale', current_date - 8, NULL, NULL, 'to a friend'), (${mine}, 2, 'purchase', current_date - 7, 4, 'EUR', NULL)`.execute(db);
  await own(mario, after);
  await sql`UPDATE portfolio.movement SET created_at = now() - interval '1 day' * (current_date - occurred_on)`.execute(db);
  const [shared, alone] = [await collection(mario, [[mine], [other]]), await collection(mario, [[mine]])];
  const place = await one(sql`INSERT INTO portfolio.place (user_id, name, kind) VALUES (${mario.userId}, ${crypto.randomUUID()}, 'box') RETURNING place_id::text AS id`);
  await sql`UPDATE portfolio.holding SET place_id = ${place}, place_note = 'on the left' WHERE holding_id = ${mine}`.execute(db);
  await sql`INSERT INTO portfolio.holding_photo (holding_id, file_name) VALUES (${mine}, ${`${crypto.randomUUID()}.jpg`})`.execute(db);

  expect((await run()).stats).toMatchObject({ copies_moved: 2, holdings_joined: 1 });
  expect(await copies(mario.userId)).toEqual(["aaa 3 normal it 1", "bbb 5 normal it 3"]);
  const { rows } = await sql`
    SELECT delta, kind, current_date - occurred_on AS days, unit_price::float AS price, note, (now()::date - created_at::date) AS added FROM portfolio.movement WHERE holding_id = ${other} ORDER BY movement_id`.execute(db);
  expect(rows).toEqual([
    { delta: 1, kind: "pack", days: 5, price: null, note: null, added: 5 }, { delta: 3, kind: "pack", days: 9, price: null, note: null, added: 9 },
    { delta: -3, kind: "sale", days: 8, price: null, note: "to a friend", added: 8 }, { delta: 2, kind: "purchase", days: 7, price: 4, note: null, added: 7 },
  ]);
  expect([await itemsOf(shared), await itemsOf(alone)]).toEqual([[2], [1]]);
  expect(await pocketsOf(alone)).toHaveLength(1);
  const { rows: [holding] } = await sql`
    SELECT place_id::text AS place, place_note AS note, (SELECT count(*)::int FROM portfolio.holding_photo p WHERE p.holding_id = h.holding_id) AS photos FROM portfolio.holding h WHERE holding_id = ${other}`.execute(db);
  expect(holding).toEqual({ place, note: "on the left", photos: 1 });
});

test("what was done before a merge can still be taken back, with the card that stays", async () => {
  await run([]);
  const [old, stays, first] = [await versionId("aaa", "1"), await versionId("bbb", "5"), await versionId("aaa", "2")];
  const [oldCard, card, place] = [await idOf("aaa 1"), await idOf("bbb 5"), async (who: Viewer) => one(sql`INSERT INTO portfolio.place (user_id, name, kind) VALUES (${who.userId}, 'Box', 'box') RETURNING place_id::text AS id`)];
  const both = async (who: Viewer): Promise<[string, string]> => [await own(who, old), await own(who, stays)]; // the merge joins the two records
  const cards = (...ids: string[]) => ids.map((holdingId) => ({ holdingId, quantity: 1 }));
  const rowsOf = async (table: string, who: Viewer) =>
    (await sql`SELECT * FROM ${sql.table(`portfolio.${table}`)} WHERE user_id = ${who.userId}`.execute(db)).rows as Record<string, unknown>[];

  /** What each one does before the merge, and what has to be there after its undo. */
  const stories: Record<string, (who: Viewer) => Promise<{ change: { ok: true; changeId: string | null }; after: () => Promise<unknown>; is: unknown }>> = {
    "put in a collection": async (who) => {
      const [records, id] = [await both(who), await collection(who, [])];
      return { change: done(await putIn(who, call({ collectionId: id, cards: cards(records[0]) }))), after: () => itemsOf(id), is: [] };
    },
    "put in together with the other card": async (who) => {
      const [records, id] = [await both(who), await collection(who, [])];
      return { change: done(await putIn(who, call({ collectionId: id, cards: cards(...records) }))), after: () => itemsOf(id), is: [] };
    },
    "taken out": async (who) => {
      const [[record], next] = [await both(who), await own(who, first)];
      const id = await collection(who, [[record], [next]]);
      await pockets(id, [old, first]);
      return { change: done(await takeOut(who, call({ collectionId: id, cards: cards(record) }))), after: () => pocketsOf(id), is: ["1 bbb 5", "2 aaa 2"] };
    },
    "a wish removed": async (who) => {
      const wish = await one(sql`INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id) VALUES (${who.userId}, ${oldCard}, ${old}) RETURNING wishlist_item_id::text AS id`);
      return { change: done(await removeWishes(who, call({ wishIds: [wish] }))), after: () => rowsOf("wishlist_item", who), is: [expect.objectContaining({ wishlist_item_id: wish, printing_id: card, variant_id: stays })] };
    },
    "an alert removed": async (who) => {
      const alertId = await one(sql`INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency) VALUES (${who.userId}, ${old}, 'below', 1, 'EUR') RETURNING price_alert_id::text AS id`);
      return { change: done(await removeAlert(who, call({ alertId }))), after: () => rowsOf("price_alert", who), is: [expect.objectContaining({ price_alert_id: alertId, variant_id: stays })] };
    },
    "left out of the trades": async (who) => ({ change: done(await leaveOut(who, call({ variantId: old }))), after: () => rowsOf("trade_exclusion", who), is: [] }),
    "put away": async (who) => {
      const [[record], box] = [await both(who), await place(who)];
      return { change: done(await putAway(who, call({ holdingIds: [record], placeId: box }))), after: async () => (await rowsOf("holding", who)).map(({ place_id }) => place_id), is: [null] };
    },
    "a new list": async (who) => {
      const list = await customSet(who, "aaa 1", "aaa 2");
      const id = await collection(who, [[await own(who, old)]], { customSet: list });
      const change = done(await changeSet(who, call({ customSetId: list, name: "New", description: "", cards: [await idOf("aaa 2"), oldCard] })));
      return { change, after: async () => [await listOf(list), await itemsOf(id)], is: [["1 bbb 5", "2 aaa 2"], [1]] };
    },
    "a list with both cards deleted": async (who) => {
      const list = await customSet(who, "aaa 1", "aaa 2", "bbb 5");
      return { change: done(await removeSet(who, call({ customSetId: list }))), after: () => listOf(list), is: ["1 aaa 2", "2 bbb 5"] };
    },
    "a file cancelled": async (who) => {
      await own(who, stays);
      const { importId } = await file(who, [old, 1, 3], [first, 2, 3]);
      return { change: done(await cancelImport(who, call({ importId }))), after: () => copies(who.userId), is: ["aaa 2 normal it 2", "bbb 5 normal it 2"] };
    },
  };
  const all = [];
  for (const [name, story] of Object.entries(stories)) {
    const who = await newPerson();
    all.push({ name, who, ...(await story(who)) });
  }

  expect((await run()).status).toBe("ok");
  for (const { name, who, change, after, is } of all) {
    expect.soft(await undo(who, call({ changeId: change.changeId! })), name).toMatchObject({ ok: true, data: { notes: [] } });
    expect.soft(await after(), name).toEqual(is);
  }
});

test("a collection that completes the old set cannot keep the card", async () => {
  await run([]);
  const complete = await collection(mario, [[await own(mario, await versionId("aaa", "1"))], [await own(mario, await versionId("aaa", "2"))]], { set: "aaa" });
  expect((await run()).stats).toMatchObject({ copies_moved: 1, copies_set_free: 1 });
  expect(await itemsOf(complete)).toEqual([1]);
  expect(await copies(mario.userId)).toEqual(["aaa 2 normal it 1", "bbb 5 normal it 1"]);
});

test("a finish that the new card has not is added to it, only for who has it", async () => {
  const rows = ROWS.map((card) => (card.set === "bbb" ? { ...card, finishes: ["nonfoil"] } : card));
  await run([], rows);
  await own(mario, await versionId("aaa", "1", "foil"));
  expect((await run(WHOLE, rows)).stats.versions_added).toEqual(["bbb 5 foil"]);
  expect(await versions("bbb", "5")).toMatchObject([{ finish: "normal", manual: false }, { finish: "foil", manual: true, cardmarket: null }]);
  expect(await copies(mario.userId)).toEqual(["bbb 5 foil it 1"]);
});

test("one person whose cards cannot move does not stop the others, and the next run ends the work", async () => {
  await run([]);
  const old = await versionId("aaa", "1");
  const others = [await newPerson(), await newPerson()];
  for (const who of [mario, gone, ...others]) await own(who, old);
  await asOwner((owner) => owner.query(`
    CREATE FUNCTION portfolio.refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'not today'; END $$;
    CREATE TRIGGER refuse BEFORE UPDATE OF variant_id ON portfolio.holding FOR EACH ROW WHEN (OLD.user_id = ${others[0]!.userId}) EXECUTE FUNCTION portfolio.refuse()`));
  const failed = await run();
  expect(failed).toMatchObject({ status: "failed", error: "the cards of 1 of 4 people could not be moved: error: not today", stats: { people_moved: 3 } });
  expect((await printings()).find(({ at }) => at === "aaa 1")).toMatchObject({ ids: ["aaa-1-en", "aaa-1-it"], retired: false });
  expect(await copies(gone.userId)).toEqual(["bbb 5 normal it 1"]); // the account is deleted, but its history stays

  await asOwner((owner) => owner.query("DROP FUNCTION portfolio.refuse CASCADE"));
  expect(await run()).toMatchObject({ status: "ok", stats: { people_moved: 1, printings_retired: 1 } });
  expect(await copies(others[0]!.userId)).toEqual(["bbb 5 normal it 1"]);
});

test("a deleted card keeps its copies, and is withdrawn only with its last id", async () => {
  await run([]);
  await own(mario, await versionId("aaa", "1"));
  const isRetired = async () => (await printings()).find(({ at }) => at === "aaa 1")!.retired;
  expect((await run([deleted("aaa-1-it")])).stats).toMatchObject({ people_moved: 0, printings_retired: 0 });
  expect(await isRetired()).toBe(false);
  await run([deleted("aaa-1-it"), deleted("aaa-1-en")]);
  expect(await isRetired()).toBe(true);
  expect(await copies(mario.userId)).toEqual(["aaa 1 normal it 1"]);
});

test("a merge towards a card that is not saved yet waits for it, also at the end of a chain", async () => {
  await run([]);
  await own(mario, await versionId("aaa", "1"));
  const migrations = [merged("aaa-1-en", "gone"), merged("gone", "ccc-9-en"), merged("aaa-1-it", "ccc-9-it")];
  expect((await run(migrations)).stats).toMatchObject({ waiting: ["aaa-1-en", "aaa-1-it"], people_moved: 0, printings_retired: 1 });
  expect(await copies(mario.userId)).toEqual(["aaa 1 normal it 1"]);
  const rows = [...ROWS, ...both("ccc", "9", "Card")];
  await run(migrations, rows); // the cards are read after the merges
  expect((await run(migrations, rows)).stats).toMatchObject({ waiting: [], people_moved: 1, ids_merged: 2 });
  expect(await copies(mario.userId)).toEqual(["ccc 9 normal it 1"]);
});
