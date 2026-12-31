// Undo. Server: WU-41. Screens: every screen that changes something.
// Every writing with `undo: true` leaves a change, and this operation takes it back.

import { z } from "zod";
import { Takes } from "./collections.ts";
import { writing } from "./core.ts";
import { notFound } from "./errors.ts";
import { ChangeId, CollectionId } from "./values.ts";

/** Why a change cannot be taken back. Nothing was changed, not even in part. */
export const undoRefused = z.strictObject({
  reason: z.enum([
    /** The copies are in a collection now. */
    "copiesAssigned",
    /** The copies went away later. */
    "copiesGone",
    /** What the change was about does not exist any more, for example a movement that was cancelled from the history. */
    "missing",
    /** A later change of the same thing has to be taken back first. */
    "superseded",
    /** Something new has taken the place, for example another alert on the same version. */
    "taken",
  ]),
  /** How many copies are missing, when it is about copies. */
  copies: z.int().min(1).nullable(),
  /** The collections that stop it: where the copies are now, or which ones complete the set. */
  collections: z.array(z.strictObject({ collectionId: CollectionId, name: z.string() })),
});

/** What did not come back as it was, although the undo was done. The screen turns each note into a sentence. */
export const UndoNote = z.discriminatedUnion("kind", [
  /** Some copies did not go back in: they were used meanwhile, or the collection does not take them now. */
  z.strictObject({
    kind: z.literal("copiesLeftOut"),
    copies: z.int().min(1),
    because: z.enum(["used", "notAccepted"]),
    /** With "notAccepted", what the collection takes now, so the sentence can name it. With more collections, the first one that refuses. Otherwise null. */
    takes: Takes.nullable(),
  }),
  /** Some copies went back to the free ones, because the old set or the old limit of the collection does not take them. `takes` is what it takes again, so the sentence can name it. */
  z.strictObject({ kind: z.literal("copiesSentBack"), copies: z.int().min(1), takes: Takes }),
  /** Some copies came back in another pocket, because theirs was taken. */
  z.strictObject({ kind: z.literal("pocketTaken"), copies: z.int().min(1) }),
  /** These collections do not complete the set again, because they changed meanwhile. */
  z.strictObject({ kind: z.literal("collectionsLeftOut"), names: z.array(z.string()).min(1) }),
  /** The collection does not exist any more, so its copies are free, or the wish has none. */
  z.strictObject({ kind: z.literal("collectionMissing") }),
  /** The name was taken meanwhile, so the thing came back with another one. */
  z.strictObject({ kind: z.literal("renamed"), name: z.string() }),
]);

/** The change was already taken back, from another window or by a press whose answer was lost. For the screen it is a yes, with the notes of that time. */
export const alreadyUndone = z.strictObject({ notes: z.array(UndoNote) });

/**
 * Takes back one change, once. It works until the end of the day after the change.
 * What was done after it stays. What cannot come back is refused as a whole, or listed in `notes` where the screens allow it.
 */
export const undo = writing({
  name: "changes.undo",
  input: z.strictObject({ changeId: ChangeId }),
  output: z.strictObject({ notes: z.array(UndoNote) }),
  errors: { notFound, alreadyUndone, undoRefused },
});
