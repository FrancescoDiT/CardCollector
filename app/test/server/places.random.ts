// Many random changes of the places, then all of them taken back in another order. After every undo the database is compared with a memory that knows
// only the changes that are left. Answers with what is wrong.
import { undo } from "@/server/changes/changes.ts";
import * as collections from "@/server/collections/collections.ts";
import { db, sql } from "@/server/db.ts";
import * as places from "@/server/places/places.ts";
import { call, forget, person } from "./help.ts";

type Spot = { place: string | null; note: string | null };
type Place = { name: string; kind: string };
type Change = { changeId: string; undone: boolean } & (
  | { kind: "create"; id: string; place: Place }
  | { kind: "update"; id: string; fields: { name?: string; kind?: string } }
  | { kind: "remove"; id: string }
  | { kind: "putAway"; to: string | null; notes: Record<string, string | null> }
  | { kind: "move"; collection: string; to: string | null }
);
/** What the server has kept of a change. */
const kept = async <Before>(changeId: string) =>
  (await sql<{ before: Before }>`SELECT before FROM portfolio.change WHERE change_id = ${changeId}`.execute(db)).rows[0]!.before;

type State = { places: Record<string, Place>; cards: Record<string, Spot>; collections: Record<string, string | null> };

async function stateOf(userId: string): Promise<State> {
  const { rows: [state] } = await sql<State>`
    SELECT (SELECT coalesce(jsonb_object_agg(place_id, jsonb_build_object('name', name, 'kind', kind)), '{}') FROM portfolio.place WHERE user_id = ${userId}) AS places,
           (SELECT coalesce(jsonb_object_agg(holding_id, jsonb_build_object('place', place_id::text, 'note', place_note)), '{}') FROM portfolio.holding WHERE user_id = ${userId}) AS cards,
           (SELECT coalesce(jsonb_object_agg(collection_id, place_id::text), '{}') FROM portfolio.collection WHERE user_id = ${userId}) AS collections`.execute(db);
  return state!;
}

export async function randomPlaces(seed: number): Promise<string[]> {
  let x = seed * 7919 + 13;
  const below = (n: number) => Math.floor(((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;

  const { who, holdings } = await person(6);
  const { rows } = await sql<{ id: string }>`
    INSERT INTO portfolio.collection (user_id, name) SELECT ${who.userId}, 'Collection ' || n FROM generate_series(1, 3) n RETURNING collection_id::text AS id`.execute(db);
  const binders = rows.map(({ id }) => id);
  const NAMES = ["Box", "Binder", "Shelf", "Drawer", "Case"];
  const KINDS = ["box", "binder", "display"] as const;
  // Some things are already in their place, and no change remembers how they got there.
  for (const name of ["Box", "Shelf"]) await places.create(who, call({ name, kind: "box" }));
  const old = Object.keys((await stateOf(who.userId)).places);
  await places.putAway(who, call({ holdingIds: holdings.slice(0, 3), placeId: old[0] as never, note: "old" }));
  await sql`UPDATE portfolio.collection SET place_id = ${old[1]} WHERE collection_id = ${binders[0]}`.execute(db);
  await sql`DELETE FROM portfolio.change WHERE user_id = ${who.userId}`.execute(db);
  const start = await stateOf(who.userId);

  const log: Change[] = [];
  const problems: string[] = [];
  let renamed = false;

  /** The state that the changes that are left should give, one after the other from the start. */
  function expected(): State {
    const left = log.filter(({ undone }) => !undone);
    const state = structuredClone(start);
    for (const change of left) {
      if (change.kind === "create") state.places[change.id] = { ...change.place };
      if (change.kind === "remove") delete state.places[change.id];
      if (change.kind === "putAway") for (const [card, note] of Object.entries(change.notes)) state.cards[card] = { place: change.to, note };
      if (change.kind === "move") state.collections[change.collection] = change.to;
      if (change.kind === "remove") {
        for (const [id, spot] of Object.entries(state.cards)) if (spot.place === change.id) state.cards[id] = { place: null, note: null };
        for (const [id, place] of Object.entries(state.collections)) if (place === change.id) state.collections[id] = null;
      }
    }
    for (const change of left) if (change.kind === "update" && state.places[change.id]) Object.assign(state.places[change.id]!, change.fields);
    for (const [id, spot] of Object.entries(state.cards)) if (spot.place && !state.places[spot.place]) state.cards[id] = { place: null, note: null };
    for (const [id, place] of Object.entries(state.collections)) if (place && !state.places[place]) state.collections[id] = null;
    return state;
  }
  async function compare(what: string) {
    const [now, wanted] = [await stateOf(who.userId), expected()];
    // A name taken meanwhile comes back with a number, and the person is told.
    if (renamed) for (const state of [now, wanted]) for (const place of Object.values(state.places)) place.name = "";
    for (const part of ["places", "cards", "collections"] as const) {
      const ids = new Set([...Object.keys(now[part]), ...Object.keys(wanted[part])]);
      for (const id of ids) {
        const [is, should] = [now[part][id], wanted[part][id]].map((value) => JSON.stringify(value ?? null, Object.keys((value as object) ?? {}).sort()));
        if (is !== should) problems.push(`${what}: ${part} ${id} is ${is} and should be ${should}`);
      }
    }
  }

  for (let step = 0; step < 14 && problems.length === 0; step++) {
    const there = Object.keys((await stateOf(who.userId)).places);
    const place = there.length > 0 ? pick(there) : null;
    const chosen = pick(["create", "update", "remove", "putAway", "putAway", "putAway", "move", "undo"] as const);
    const fields = { name: pick(NAMES), kind: pick(KINDS) };
    if (chosen === "create") {
      const answer = await places.create(who, call(fields));
      if (answer.ok) log.push({ changeId: answer.changeId!, undone: false, kind: "create", id: answer.data.place.placeId, place: fields });
    } else if (chosen === "update" && place) {
      const answer = await places.update(who, call({ placeId: place as never, ...fields }));
      if (answer.ok && answer.changeId) {
        const { fields: changed } = await kept<{ fields: Record<string, [string, string]> }>(answer.changeId);
        log.push({ changeId: answer.changeId, undone: false, kind: "update", id: place, fields: Object.fromEntries(Object.entries(changed).map(([key, [, to]]) => [key, to])) });
      }
    } else if (chosen === "remove" && place) {
      const answer = await places.remove(who, call({ placeId: place as never }));
      if (answer.ok) log.push({ changeId: answer.changeId!, undone: false, kind: "remove", id: place });
    } else if (chosen === "putAway") {
      const cards = holdings.filter(() => below(2) === 0);
      const note = pick([undefined, null, "a", "b"]);
      const to = below(4) === 0 ? null : place;
      if (cards.length === 0) continue;
      const answer = await places.putAway(who, call({ holdingIds: cards as never[], placeId: to as never, ...(note !== undefined && { note }) }));
      if (!answer.ok) problems.push(`putAway: ${answer.error.code}`);
      else if (answer.changeId) {
        const { spots } = await kept<{ spots: { h: string; toNote: string | null }[] }>(answer.changeId);
        log.push({ changeId: answer.changeId, undone: false, kind: "putAway", to, notes: Object.fromEntries(spots.map(({ h, toNote }) => [h, toNote])) });
      }
    } else if (chosen === "move") {
      const collection = pick(binders);
      const answer = await collections.update(who, call({ collectionId: collection, placeId: place }));
      if (!answer.ok) problems.push(`move: ${answer.error.code}`);
      else if (answer.changeId) log.push({ changeId: answer.changeId, undone: false, kind: "move", collection, to: place });
    } else if (chosen === "undo") await takeBack(`step ${step}`);
  }
  // The change of a place whose creation was taken back has nothing left to change.
  const possible = (change: Change) =>
    !change.undone && !(change.kind === "update" && log.some((one) => one.kind === "create" && one.id === change.id && one.undone));
  for (let left = 300; log.some(possible) && left > 0 && problems.length === 0; left--) await takeBack("at the end");
  if (problems.length === 0 && log.some(possible)) problems.push("some changes cannot be taken back any more");

  async function takeBack(when: string) {
    const change = pick(log.filter(({ undone }) => !undone));
    if (!change) return;
    const answer = await undo(who, call({ changeId: change.changeId }));
    if (answer.ok) {
      change.undone = true;
      if (answer.data.notes.length > 0) renamed = true;
    } else if (answer.error.code !== "undoRefused" || (answer.error.details as { reason: string }).reason !== "missing") problems.push(`${change.kind}: ${JSON.stringify(answer.error)}`);
    await compare(`${when}, ${change.kind} taken back`);
  }

  await forget(who);
  return problems;
}
