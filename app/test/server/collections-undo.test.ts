// What an undo of a collection says and refuses, and the name, colour, description and place that go back on their own (WU-47, step 10).
import { beforeAll, expect, test, vi } from "vitest";
import { undo } from "@/server/changes/changes.ts";
import * as collections from "@/server/collections/collections.ts";
import * as places from "@/server/places/places.ts";
import type { Viewer } from "@/server/session.ts";
import type { Version } from "./cards.ts";
import { cardsOf, customSet, make, put, takeAllOut, twoExpansions } from "./collections.help.ts";
import { call, done, newPerson, own, refused } from "./help.ts";

let magic: (n: number, words?: string) => Promise<Version>, pokemon: (n: number) => Promise<Version>;
beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ magic, pokemon } = await twoExpansions());
});

const one = async (who: Viewer, collectionId: string) => done(await collections.one(who, { collectionId })).data;
const back = async (who: Viewer, { changeId }: { changeId: string | null }) => done(await undo(who, call({ changeId: changeId! }))).data.notes;
const change = async (who: Viewer, collectionId: string, input: Omit<Parameters<typeof collections.update>[1]["input"], "collectionId">) => done(await collections.update(who, call({ collectionId, ...input })));
const missing = refused("undoRefused", { reason: "missing", copies: null, collections: [] });

test("a new collection goes away, but not with copies inside, and not twice", async () => {
  const who = await newPerson();
  const input = { description: "", hue: 5, takes: { kind: "all" as const } };
  const made = done(await collections.create(who, call({ ...input, name: "New" })));
  const id = made.data.collectionId;
  const inside = await put(who, id, [await own(who, (await magic(1)).variantId, 2), 2]);
  const no = await undo(who, call({ changeId: made.changeId! }));
  expect(no).toEqual(refused("undoRefused", { reason: "copiesAssigned", copies: 2, collections: [{ collectionId: id, name: "New" }] }));
  await back(who, inside);
  expect(await back(who, made)).toEqual([]);
  expect(await collections.one(who, { collectionId: id })).toEqual(refused("notFound"));

  const gone = done(await collections.create(who, call({ ...input, name: "Gone" })));
  const renamed = await change(who, gone.data.collectionId, { name: "Gone away" });
  done(await collections.remove(who, call({ collectionId: gone.data.collectionId })));
  for (const { changeId } of [gone, renamed]) expect(await undo(who, call({ changeId: changeId! }))).toEqual(missing);
});

test("copies used in another collection stay there, and the note says how many", async () => {
  const who = await newPerson();
  const [a, b, card] = [await make(who, "A"), await make(who, "B"), await own(who, (await magic(1)).variantId, 3)];
  await put(who, a, [card, 3]);
  const out = await takeAllOut(who, a, card);
  await put(who, b, [card, 2]);
  expect(await back(who, out)).toEqual([{ kind: "copiesLeftOut", copies: 2, because: "used", takes: null }]);
  expect([(await one(who, a)).copies, (await one(who, b)).copies]).toEqual([1, 2]);
});

test("copies that the set of now does not take wait for the undo of the set, and the note names it", async () => {
  const who = await newPerson();
  const [id, card, beast] = [await make(who, "A"), await own(who, (await magic(1)).variantId), await own(who, (await pokemon(1)).variantId)];
  await put(who, id, card, beast);
  const out = await takeAllOut(who, id, beast);
  const { setId, printingId } = await magic(1);
  const chosen = await change(who, id, { completes: { kind: "set", setId } });
  expect(await back(who, out)).toEqual([{ kind: "copiesLeftOut", copies: 1, because: "notAccepted", takes: { kind: "set", set: expect.objectContaining({ setId }) } }]);
  expect(await back(who, chosen)).toEqual([]);
  expect(await cardsOf(who, id)).toBe("1 1");

  // The other way: the set goes back to the one of before, which does not take what has come in since
  const customSetId = await customSet(who, "Mine", [printingId]);
  await takeAllOut(who, id, beast);
  await change(who, id, { completes: { kind: "customSet", customSetId } });
  const free = await change(who, id, { completes: null });
  await put(who, id, beast);
  expect(await back(who, free)).toEqual([{ kind: "copiesSentBack", copies: 1, takes: { kind: "customSet", customSet: { customSetId, name: "Mine", games: ["magic"] } } }]);
  expect(await cardsOf(who, id)).toBe("1");
});

test("a pocket taken since then is said too", async () => {
  const who = await newPerson();
  const id = await make(who, "A");
  const cards = [await magic(1), await magic(2), await magic(3)];
  const holdings = await Promise.all(cards.map(({ variantId }) => own(who, variantId)));
  await put(who, id, ...holdings);
  const out = await takeAllOut(who, id, holdings[0]!);
  done(await collections.moveCard(who, call({ collectionId: id, card: cards[1]!.variantId, from: { page: 1, pocket: 2 }, to: { page: 1, pocket: 1 }, other: null })));
  expect(await back(who, out)).toEqual([{ kind: "pocketTaken", copies: 1 }]);
  expect(await cardsOf(who, id)).toBe("2  3 1");
});

test("a name goes back on its own, with a number when somebody has taken it", async () => {
  const who = await newPerson();
  const id = await make(who, "First");
  const [second, colour, third] = [await change(who, id, { name: "Second" }), await change(who, id, { hue: 200, description: "Blue" }), await change(who, id, { name: "Third" })];
  // The later name stays when an earlier one is taken back
  expect(await back(who, second)).toEqual([]);
  expect(await one(who, id)).toMatchObject({ name: "Third", hue: 200, description: "Blue" });
  await make(who, "first");
  expect(await back(who, third)).toEqual([{ kind: "renamed", name: "First (2)" }]);
  expect(await one(who, id)).toMatchObject({ name: "First (2)", hue: 200, description: "Blue" });
  expect(await back(who, colour)).toEqual([]);
  expect(await one(who, id)).toMatchObject({ name: "First (2)", hue: 10, description: "" });
});

test("the undo of a name moves no card, not even one whose old pocket is free again", async () => {
  const who = await newPerson();
  const id = await make(who, "A");
  const [one, two] = [await magic(1), await magic(2)];
  const holdings = [await own(who, one.variantId), await own(who, two.variantId)];
  await put(who, id, ...holdings);
  const out = await takeAllOut(who, id, holdings[0]!);
  done(await collections.moveCard(who, call({ collectionId: id, card: two.variantId, from: { page: 1, pocket: 2 }, to: { page: 1, pocket: 1 }, other: null })));
  await back(who, out);
  const renamed = await change(who, id, { name: "B" });
  done(await collections.moveCard(who, call({ collectionId: id, card: two.variantId, from: { page: 1, pocket: 1 }, to: { page: 1, pocket: 9 }, other: null })));
  const seen = await cardsOf(who, id);
  expect(await back(who, renamed)).toEqual([]);
  expect(await cardsOf(who, id)).toBe(seen);
});

test("a collection goes back to the place where it was, also when a place has been removed since then", async () => {
  const who = await newPerson();
  const id = await make(who, "A");
  const place = async (name: string) => done(await places.create(who, call({ name, kind: "box" }))).data.place.placeId;
  const [box, binder, shelf] = [await place("Box"), await place("Binder"), await place("Shelf")];
  const where = async () => (await one(who, id)).place?.name ?? null;
  await change(who, id, { placeId: box });
  const moved = await change(who, id, { placeId: binder });
  done(await places.remove(who, call({ placeId: binder })));
  expect(await where()).toBeNull();
  // The removal says where it was, and never where it should be
  expect(await back(who, moved)).toEqual([]);
  expect(await where()).toBe("Box");

  const again = await change(who, id, { placeId: shelf });
  done(await places.remove(who, call({ placeId: box })));
  expect(await back(who, again)).toEqual([]);
  expect(await where()).toBeNull(); // a place that is gone is none
});
