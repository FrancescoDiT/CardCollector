import { expect, test } from "vitest";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import * as places from "@/server/places/places.ts";
import type { Viewer } from "@/server/session.ts";
import { anna, call, done, forget, mario, person, refused } from "./help.ts";
import { randomPlaces } from "./places.random.ts";

const takeBack = (who: Viewer, changeId: string | null) => undo(who, call({ changeId: changeId! }));
const made = async (who: Viewer, name: string, kind: "box" | "binder" | "display" = "box") => done(await places.create(who, call({ name, kind }))).data.place.placeId;
const listed = async (who: Viewer) => done(await places.list(who, {})).data;
const spots = async ({ userId }: Viewer) =>
  (await sql<{ place: string | null; note: string | null }>`
    SELECT place_id AS place, place_note AS note FROM portfolio.holding WHERE user_id = ${userId} ORDER BY holding_id`.execute(db)).rows.map(({ place, note }) => [place, note]);

test("a name is taken also with other capital letters, and only for the same person", async () => {
  await made(mario, " Trial box ");
  expect(await places.create(mario, call({ name: "TRIAL BOX", kind: "box" }))).toEqual(refused("nameTaken"));
  await made(anna, "Trial box");
});

test("the same call sent twice is saved once, has the same answer twice, and is taken back once", async () => {
  const press = call({ name: "Trial shelf", kind: "display" as const });
  const [one, two] = await Promise.all([places.create(mario, press), places.create(mario, press)]);
  expect(done(one)).toMatchObject({ data: { place: { name: "Trial shelf" } }, changeId: press.changeId });
  expect(two).toEqual(one);
  expect((await listed(mario)).places.filter(({ name }) => name === "Trial shelf")).toHaveLength(1);
  expect(await takeBack(anna, press.changeId)).toEqual(refused("notFound"));
  expect(await takeBack(mario, press.changeId)).toEqual({ ok: true, data: { notes: [] }, changeId: null });
  expect(await takeBack(mario, press.changeId)).toEqual(refused("alreadyUndone", { notes: [] }));
});

test("an undo sent twice has the same notes twice, and the change that it took back still has its first answer", async () => {
  const { who } = await person(1);
  const placeId = await made(who, "Trial twice");
  const press = call({ placeId });
  const removed = await places.remove(who, press);
  await made(who, "Trial twice");
  const notes = [{ kind: "renamed", name: "Trial twice (2)" }];
  expect(await takeBack(who, press.changeId)).toMatchObject({ ok: true, data: { notes } });
  expect(await takeBack(who, press.changeId)).toEqual(refused("alreadyUndone", { notes }));
  expect(await places.remove(who, press)).toEqual(removed);
});

test("a change that changes nothing offers no undo", async () => {
  const placeId = await made(mario, "Trial same");
  expect(await places.update(mario, call({ placeId, name: "Trial same", kind: "box" }))).toEqual({ ok: true, data: {}, changeId: null });
});

test("the copies of the list are the copies of the person, each one counted once", async () => {
  const { places: all, withoutPlace } = await listed(mario);
  const { rows: [owned] } = await sql<{ copies: number }>`SELECT sum(quantity)::int AS copies FROM portfolio.holding WHERE user_id = 1`.execute(db);
  expect(all.reduce((sum, { copies }) => sum + copies, withoutPlace)).toBe(owned!.copies);
});

test("the undo of a deletion brings back the place with its id, its cards, their notes and its collections", async () => {
  const { who, holdings } = await person(5);
  const placeId = await made(who, "Trial binder", "binder");
  done(await places.putAway(who, call({ holdingIds: holdings.slice(0, 3), placeId, note: "page 1" })));
  await sql`INSERT INTO portfolio.collection (user_id, name, place_id) VALUES (${who.userId}, 'Trial', ${placeId})`.execute(db);
  const before = [await listed(who), await spots(who)];
  expect(await places.remove(anna, call({ placeId }))).toEqual(refused("notFound"));
  const { data, changeId } = done(await places.remove(who, call({ placeId })));
  expect(data).toEqual({ freeCopies: 6, collections: 1 });
  expect(await listed(who)).toEqual({ places: [], withoutPlace: 10 });
  expect(await takeBack(who, changeId)).toMatchObject({ ok: true, data: { notes: [] } });
  expect([await listed(who), await spots(who)]).toEqual(before);
  await forget(who);
});

test("a place whose name was taken meanwhile comes back with a number, also when the name is as long as it can be", async () => {
  const name = `Trial ${"x".repeat(34)}`;
  const { changeId } = done(await places.remove(anna, call({ placeId: await made(anna, name) })));
  await made(anna, name);
  const { data } = done(await takeBack(anna, changeId));
  const renamed = `Trial ${"x".repeat(30)} (2)`;
  expect(data.notes).toEqual([{ kind: "renamed", name: renamed }]);
  expect((await listed(anna)).places.map((place) => place.name)).toContain(renamed);
});

test("putting away: other people's things, cards without free copies, and the note", async () => {
  const { who, holdings } = await person(3);
  const [first, second, busy] = holdings as [string, string, string];
  const [box, binder] = [await made(who, "Box"), await made(who, "Binder")];
  const other = await made(anna, "Trial of Anna");
  const { rows: [hers] } = await sql<{ id: string }>`SELECT holding_id::text AS id FROM portfolio.holding WHERE user_id = 2 AND quantity > allocated LIMIT 1`.execute(db);
  expect(await places.putAway(who, call({ holdingIds: [first], placeId: other }))).toEqual(refused("notFound"));
  expect(await places.putAway(who, call({ holdingIds: [first, hers!.id], placeId: box }))).toEqual(refused("notFound"));
  expect(await spots(who)).toEqual([[null, null], [null, null], [null, null]]);

  // Both copies of the third card are in a collection, so it has nothing to put away.
  await sql`WITH k AS (INSERT INTO portfolio.collection (user_id, name) VALUES (${who.userId}, 'Trial') RETURNING collection_id)
            INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity) SELECT collection_id, ${busy}, 2 FROM k`.execute(db);
  const all = { holdingIds: [first, second, busy, first] };
  expect(done(await places.putAway(who, call({ ...all, placeId: box, note: "row 2" }))).data).toEqual({ cards: 2, copies: 4 });
  expect(await spots(who)).toEqual([[box, "row 2"], [box, "row 2"], [null, null]]);
  expect(await places.putAway(who, call({ ...all, placeId: box }))).toEqual({ ok: true, data: { cards: 2, copies: 4 }, changeId: null }); // the notes stay
  done(await places.putAway(who, call({ holdingIds: [first], placeId: binder }))); // another place: the old note says nothing about it
  expect(await spots(who)).toEqual([[binder, null], [box, "row 2"], [null, null]]);
  await forget(who);
});

test("a change taken back leaves what later changes have done", async () => {
  const { who, holdings } = await person(1);
  const box = done(await places.create(who, call({ name: "Box", kind: "box" })));
  const binder = await made(who, "Binder");
  const inBox = done(await places.putAway(who, call({ holdingIds: holdings, placeId: box.data.place.placeId, note: "back" })));
  const inBinder = done(await places.putAway(who, call({ holdingIds: holdings, placeId: binder, note: "page 3" })));
  done(await takeBack(who, inBox.changeId));
  expect(await spots(who)).toEqual([[binder, "page 3"]]);
  done(await takeBack(who, inBinder.changeId));
  expect(await spots(who)).toEqual([[null, null]]);

  const placeId = box.data.place.placeId;
  const { changeId: removed } = done(await places.remove(who, call({ placeId })));
  expect(await takeBack(who, box.changeId)).toEqual(refused("undoRefused", { reason: "missing", copies: null, collections: [] }));
  done(await takeBack(who, removed));
  done(await takeBack(who, box.changeId)); // an undo that was refused can be tried again
  expect((await listed(who)).places.map(({ name }) => name)).toEqual(["Binder"]);
  await forget(who);
});

test("random changes, taken back in another order, leave what was there before", { timeout: 60_000 }, async () => {
  for (let seed = 1; seed <= 40; seed++) expect(await randomPlaces(seed), `seed ${seed}`).toEqual([]);
});
