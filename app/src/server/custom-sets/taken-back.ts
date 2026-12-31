// The undo of what is done to a custom set, with the collections that complete it (WU-48, steps 3, 5, 7 and 8).
import "server-only";
import type { z } from "zod";
import type { UndoNote, undoRefused } from "@/contracts/changes.ts";
import * as contracts from "@/contracts/custom-sets.ts";
import { linkAgain, makeRoom, takeBack, type Moves, type Outcome } from "../collections/moves.ts";
import { missing, notesOf } from "../collections/taken-back.ts";
import { sql, type Trx } from "../db.ts";
import { freeName } from "../names.ts";
import type { Viewer } from "../session.ts";
import { completing, customSetOf, writeList, writeTexts, type CustomSet } from "./card-list.ts";

type Undoing<Before> = {
  viewer: Viewer; trx: Trx; changeId: string; before: Before;
  refuse: (code: "undoRefused", details: z.input<typeof undoRefused>) => never;
  note: (note: z.input<typeof UndoNote>) => void;
};

/** What a change of a set keeps. `moves.ts` reads these names. `cards` is the old list, or null when it has not changed. `moves` has what has left each collection. */
export type Changed = Pick<CustomSet, "name" | "description"> & { customSetId: string; cards: string[] | null; moves: Record<string, Moves> };
/** What the deletion keeps: for each collection every pocket, and the limits before and after. */
export type Removed = CustomSet & { customSetId: string; moves: Record<string, Moves> };

/** A later change of the same set, that nobody has taken back. A message can stay open in another window, so the screen alone cannot keep the order. */
async function changedLater(trx: Trx, userId: string, changeId: string, customSetId: string): Promise<boolean> {
  const { rows } = await sql`
    SELECT 1 FROM portfolio.change o JOIN portfolio.change m ON m.user_id = o.user_id AND m.change_id = ${changeId}
     WHERE o.user_id = ${userId} AND o.operation IN (${contracts.update.name}, ${contracts.remove.name}) AND o.before ->> 'customSetId' = ${customSetId}
       AND o.undone_at IS NULL AND o.made_at > m.made_at`.execute(trx);
  return rows.length > 0;
}

/** The creation. The set does not go away while a collection completes it. */
export async function creationBack({ viewer, trx, changeId, before: { customSetId }, refuse }: Undoing<{ customSetId: string }>) {
  if (!(await customSetOf(trx, viewer, customSetId))) refuse("undoRefused", missing);
  const collections = await completing(trx, viewer, customSetId);
  if (collections.length > 0 || (await changedLater(trx, viewer.userId, changeId, customSetId))) refuse("undoRefused", { reason: "superseded", copies: null, collections });
  await sql`DELETE FROM portfolio.custom_set WHERE custom_set_id = ${customSetId}`.execute(trx);
}

/** The list goes back first: the copies that only the new one takes leave, then those that had left come back, also the ones that were waiting for a card of this list. */
async function listBack({ viewer, trx, changeId, note }: Undoing<Changed>, customSetId: string, cards: string[], moves: Changed["moves"]) {
  const { userId } = viewer;
  const { sentBack, collections } = await makeRoom(trx, userId, changeId, customSetId, cards);
  await writeList(trx, userId, customSetId, cards);
  const outcomes: (Outcome & { collection: string })[] = [];
  for (const collection of collections) outcomes.push({ collection, ...(await takeBack(trx, userId, changeId, collection)) });

  const sum = (what: "used" | "waits" | "taken") => outcomes.reduce((all, outcome) => all + outcome[what], 0);
  const said = { used: 0, waits: 0, sentBack: 0, taken: 0 };
  // Each sentence names what a collection takes: the first one that refuses, and for the copies sent back this set
  const refusing = outcomes.find(({ waits }) => waits > 0)?.collection ?? "";
  const following = outcomes.find(({ goal }) => goal.custom === customSetId)?.collection ?? "";
  for (const one of await notesOf(trx, viewer, refusing, { ...said, used: sum("used"), waits: sum("waits") })) note(one);
  for (const one of await notesOf(trx, viewer, following, { ...said, sentBack, taken: sum("taken") })) note(one);
  if (Object.entries(moves).some(([collection, { out = [] }]) => out.length > 0 && !collections.includes(collection))) note({ kind: "collectionMissing" });
}

export async function changeBack(context: Undoing<Changed>) {
  const { viewer, trx, changeId, before: { customSetId, name, description, cards, moves }, refuse, note } = context;
  const now = (await customSetOf(trx, viewer, customSetId)) ?? refuse("undoRefused", missing);
  if (await changedLater(trx, viewer.userId, changeId, customSetId)) refuse("undoRefused", { reason: "superseded", copies: null, collections: [] });
  if (cards) await listBack(context, customSetId, cards, moves);
  const free = await freeName(trx, "custom_set", viewer.userId, name, customSetId);
  if (free !== name && free !== now.name) note({ kind: "renamed", name: free });
  await writeTexts(trx, customSetId, { name: free, description });
}

/** The set comes back with its own id, so its address works again and the changes made before the deletion still find it. */
export async function removalBack({ viewer: { userId }, trx, changeId, before: { customSetId, name, description, createdAt, cards }, note }: Undoing<Removed>) {
  const free = await freeName(trx, "custom_set", userId, name);
  if (free !== name) note({ kind: "renamed", name: free });
  await sql`
    INSERT INTO portfolio.custom_set (custom_set_id, user_id, name, description, created_at) OVERRIDING SYSTEM VALUE
    VALUES (${customSetId}, ${userId}, ${free}, ${description}, ${createdAt}::timestamptz)`.execute(trx);
  await writeList(trx, userId, customSetId, cards);
  // Not only those of the deletion: one can have lost the set before, with a change that is undone since. Where no change has touched the limits there is nothing to do
  const { rows: collections } = await sql<{ id: string; name: string }>`
    SELECT collection_id::text AS id, name FROM portfolio.collection
     WHERE user_id = ${userId} AND collection_id::text IN (
           SELECT k.id FROM portfolio.change c CROSS JOIN LATERAL jsonb_each(c.before -> 'moves') AS k (id, moves) WHERE c.user_id = ${userId} AND k.moves ? 'goal')
     ORDER BY lower(name), collection_id`.execute(trx);
  const names: string[] = [];
  for (const collection of collections) if (!(await linkAgain(trx, userId, changeId, collection.id))) names.push(collection.name);
  if (names.length > 0) note({ kind: "collectionsLeftOut", names });
}
