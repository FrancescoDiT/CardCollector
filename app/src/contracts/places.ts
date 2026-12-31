// Places. Server: WU-46. Screens: WU-26, WU-27, WU-30.
// Where the copies are in the house: a box, a binder, a display. The free copies of a card follow the card, those in a collection follow the collection.

import { z } from "zod";
import { reading, writing } from "./core.ts";
import { nameTaken, notFound } from "./errors.ts";
import { CollectionId, Count, HoldingId, MAX_SELECTED, Name, PlaceId, line } from "./values.ts";

export const PlaceKind = z.enum(["box", "binder", "display"]);

/** A place in few words. Every list that names one uses it. */
export const PlaceBrief = z.strictObject({ placeId: PlaceId, name: z.string(), kind: PlaceKind });

export const Place = PlaceBrief.extend({
  /** Everything that is there: the free copies put there, and all the copies of the collections kept there. */
  copies: Count,
  /** How many of `copies` are free ones. */
  freeCopies: Count,
  /** The collections kept there, by name. */
  collections: z.array(z.strictObject({ collectionId: CollectionId, name: z.string() })),
});

/** Every place of the person, by name, with what is inside, and the copies that have no place. There are few, so there are no pages. */
export const list = reading({
  name: "places.list",
  live: true,
  input: z.strictObject({}),
  output: z.strictObject({
    places: z.array(Place),
    /** Copies that are nowhere: free ones without a place, and those of the collections without a place. */
    withoutPlace: Count,
  }),
});

/** Makes a place. It comes back whole, so the picker can choose it at once. */
export const create = writing({
  name: "places.create",
  undo: true,
  input: z.strictObject({ name: Name, kind: PlaceKind }),
  output: z.strictObject({ place: Place }),
  errors: { nameTaken },
});

/** Changes name and kind of a place. */
export const update = writing({
  name: "places.update",
  undo: true,
  input: z.strictObject({ placeId: PlaceId, name: Name, kind: PlaceKind }),
  output: z.strictObject({}),
  errors: { notFound, nameTaken },
});

/** Removes a place. Its cards and collections stay, without a place, and the notes about the position go away. The undo puts them all back. */
export const remove = writing({
  name: "places.remove",
  undo: true,
  input: z.strictObject({ placeId: PlaceId }),
  output: z.strictObject({ freeCopies: Count, collections: Count }),
  errors: { notFound },
});

/** Says where the free copies of some cards are. The copies in a collection stay where the collection is. */
export const putAway = writing({
  name: "places.putAway",
  undo: true,
  input: z.strictObject({
    holdingIds: z.array(HoldingId).min(1).max(MAX_SELECTED),
    /** Null means "no place", and then the note goes away too. */
    placeId: PlaceId.nullable(),
    /** Where exactly, for example "page 12". Null takes the note away. When it is not sent, a card that stays in the same place keeps its own. */
    note: line(40).nullable().optional(),
  }),
  /** The cards that had free copies to put there, and those copies. */
  output: z.strictObject({ cards: Count, copies: Count }),
  errors: { notFound },
});
