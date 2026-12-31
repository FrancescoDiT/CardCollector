// The memory of the changes, portfolio.change, whatever the change is (WU-41). What each undo puts back is in the tests of its domain.
import { beforeAll, expect, test, vi } from "vitest";
import { undo } from "@/server/changes/changes.ts";
import { db, sql } from "@/server/db.ts";
import * as places from "@/server/places/places.ts";
import { call, done, newPerson, refused } from "./help.ts";
import { tablesOf } from "./tables.ts";

beforeAll(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

test("the same number of two people makes two changes, and each one takes back their own", async () => {
  const [one, two] = [await newPerson(), await newPerson()];
  const press = call({ name: "Box", kind: "box" as const });
  const [first, second] = await Promise.all([places.create(one, press), places.create(two, press)]);
  expect(done(first).data.place.placeId).not.toBe(done(second).data.place.placeId);
  done(await undo(one, call({ changeId: press.changeId })));
  expect([(await tablesOf(one)).place!.length, (await tablesOf(two)).place!.length]).toEqual([0, 1]);
  expect((await tablesOf(two)).change).toMatchObject([{ change_id: press.changeId, undone_at: null }]);
});

test("changes sent together have the order in which they were saved", async () => {
  const who = await newPerson();
  await Promise.all(Array.from({ length: 8 }, (_, i) => places.create(who, call({ name: `Box ${i}`, kind: "box" as const }))));
  const { rows } = await sql<{ id: string }>`SELECT before ->> 'placeId' AS id FROM portfolio.change WHERE user_id = ${who.userId} ORDER BY made_at`.execute(db);
  const ids = rows.map(({ id }) => Number(id));
  expect(ids).toHaveLength(8);
  expect(ids).toEqual(ids.toSorted((a, b) => a - b));
});

test("two windows that press at the same moment take it back once", async () => {
  const who = await newPerson();
  const { changeId } = done(await places.create(who, call({ name: "Box", kind: "box" })));
  const answers = await Promise.all([1, 2, 3].map(() => undo(who, call({ changeId: changeId! }))));
  expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
  expect(answers.filter(({ ok }) => !ok)).toEqual([refused("alreadyUndone", { notes: [] }), refused("alreadyUndone", { notes: [] })]);
});

test("a refused undo changes nothing, not even its own row, and what it needs stays on the server", async () => {
  const who = await newPerson();
  const press = call({ name: "Box", kind: "box" as const });
  const { data } = done(await places.create(who, press));
  done(await places.remove(who, call({ placeId: data.place.placeId })));
  const before = await tablesOf(who);
  expect(await undo(who, call({ changeId: press.changeId }))).toMatchObject({ error: { code: "undoRefused" } });
  expect(await tablesOf(who)).toEqual(before);
  expect(await undo(who, call({ changeId: press.changeId, before: { placeId: "1" } } as never))).toMatchObject({ error: { code: "invalidInput" } });
});
