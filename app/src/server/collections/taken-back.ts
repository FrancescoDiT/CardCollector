// The undo of what the operations of the collections do, on top of `takeBack`: the notes for the person, and name, description, colour and place (WU-47, step 10).
import "server-only";
import type { z } from "zod";
import type { UndoNote, undoRefused } from "@/contracts/changes.ts";
import type { Takes } from "@/contracts/collections.ts";
import { remove as removePlace } from "@/contracts/places.ts";
import { sql, type Reader, type Trx } from "../db.ts";
import { freeName } from "../names.ts";
import type { Looks, Viewer } from "../session.ts";
import { takesBrief } from "../sql/takes.ts";
import { takeBack, type Moves, type Outcome } from "./moves.ts";

type Note = z.input<typeof UndoNote>;

/** What the notes say of the copies, for one collection or for the sum of more (WU-45, WU-48). `collection` is the one that refuses, whose limits the sentence names. */
export async function notesOf(q: Reader, viewer: Looks, collection: string, { used, waits, sentBack, taken }: Omit<Outcome, "goal">): Promise<Note[]> {
  const notes: Note[] = [];
  if (used > 0) notes.push({ kind: "copiesLeftOut", copies: used, because: "used", takes: null });
  if (waits > 0 || sentBack > 0) {
    const { rows: [now] } = await sql<{ takes: z.input<typeof Takes> }>`SELECT ${takesBrief(viewer, "k")} AS takes FROM portfolio.collection k WHERE k.collection_id = ${collection}`.execute(q);
    if (waits > 0) notes.push({ kind: "copiesLeftOut", copies: waits, because: "notAccepted", takes: now!.takes });
    if (sentBack > 0) notes.push({ kind: "copiesSentBack", copies: sentBack, takes: now!.takes });
  }
  if (taken > 0) notes.push({ kind: "pocketTaken", copies: taken });
  return notes;
}

/** The old and the new value of each field that a change has written, as they are in the database. They are in `before.fields`, where places.ts reads `place` too. */
export type Fields = { name?: [string, string]; description?: [string | null, string | null]; hue?: [number | null, number]; place?: [string | null, string | null] };
/** The column of each field. */
export const COLUMNS = { name: "name", description: "description", hue: "hue", place: "place_id" } as const;
type Step = { fields: Fields; counts: boolean };

/** The value of the last change that counts, or the one before the first. */
function wantedField<Name extends keyof Fields>(log: Step[], name: Name) {
  const steps = log.flatMap(({ fields, counts }) => (fields[name] ? [{ from: fields[name][0], to: fields[name][1], counts }] : []));
  return (steps.findLast(({ counts }) => counts)?.to ?? steps[0]!.from) as NonNullable<Fields[Name]>[1] | null;
}

/** Gives back each field of a change that is already marked as undone, on its own: a later change of the same field stays. */
async function fieldsBack(trx: Trx, { userId }: Viewer, collection: string, fields: Fields, note: (note: Note) => void) {
  // The removal of a place says where the collection was, and never where it should be
  const { rows: log } = await sql<Step>`
    SELECT before -> 'fields' AS fields, undone_at IS NULL AND operation <> ${removePlace.name} AS counts FROM portfolio.change
     WHERE user_id = ${userId} AND before -> 'moves' ? ${collection} AND before ? 'fields' ORDER BY made_at`.execute(trx);
  const set = [];
  for (const field of Object.keys(fields) as (keyof Fields)[]) {
    let value = wantedField(log, field);
    if (field === "name") {
      const name = await freeName(trx, "collection", userId, value as string, collection);
      if (name !== value) note({ kind: "renamed", name });
      value = name;
    }
    // A place that is gone is none
    set.push(sql`${sql.ref(COLUMNS[field])} = ${field === "place" ? sql`(SELECT place_id FROM portfolio.place WHERE place_id = ${value} AND user_id = ${userId})` : value}`);
  }
  await sql`UPDATE portfolio.collection SET ${sql.join(set)} WHERE collection_id = ${collection}`.execute(trx);
}

/** What a change of one collection keeps. The collection is in `moves` also when only its fields have changed. */
export type Kept = { collectionId: string; moves: Record<string, Moves>; fields?: Fields };
type Undoing = {
  viewer: Viewer; trx: Trx; changeId: string; before: Kept;
  refuse: (code: "undoRefused", details: z.input<typeof undoRefused>) => never;
  note: (note: Note) => void;
};
export const missing: z.input<typeof undoRefused> = { reason: "missing", copies: null, collections: [] };

/** The undo of every operation on one collection, but its creation. */
export async function collectionBack({ viewer, trx, changeId, before: { collectionId, moves, fields }, refuse, note }: Undoing) {
  const { rows } = await sql`SELECT 1 FROM portfolio.collection WHERE user_id = ${viewer.userId} AND collection_id = ${collectionId}`.execute(trx);
  if (rows.length === 0) refuse("undoRefused", missing);
  // When only the fields have changed no card moves, not even one whose old pocket is free again
  if (Object.keys(moves[collectionId]!).length > 0) {
    for (const one of await notesOf(trx, viewer, collectionId, await takeBack(trx, viewer.userId, changeId, collectionId))) note(one);
  }
  if (fields) await fieldsBack(trx, viewer, collectionId, fields, note);
}
