// The refusals shared by several operations. Each name is the code itself, so a contract lists them as `errors: { notFound }`.
// The ones of a single domain are in the file of that domain. A code means the same thing everywhere.

import { z } from "zod";
import { PrintingBrief, RarityTells, Version } from "./cards-in-common.ts";
import { CardLanguage, CollectionId, Condition, Count, Day, HoldingId } from "./values.ts";

/** Nothing more to say than the code. */
export const nothing = z.strictObject({});

/** What does not exist and what belongs to another person have the same answer, so nobody learns which ids are used. */
export const notFound = nothing;
/** This name is already used, for example by another collection of the same person. Capital letters and the spaces at the two ends do not count. */
export const nameTaken = nothing;
/** The day is after today. */
export const futureDate = nothing;
/** Something changed in the meantime in another window. Nothing was saved, and the page has to be read again. */
export const changedMeanwhile = nothing;
/** The file is larger than it can be. A browser that checks before sending never sees it. */
export const fileTooLarge = z.strictObject({ maxBytes: z.int().min(1) });

// ---------- copies ----------

/** Collections that hold copies of a card, with how many. */
export const InCollections = z.array(z.strictObject({ collectionId: CollectionId, name: z.string(), copies: z.int().min(1) }));

/** The free copies are fewer than the ones asked. The others are in collections. */
export const notEnoughFree = z.strictObject({ free: Count, owned: Count, collections: InCollections });
/** On that day, or on a later one, there would be fewer copies than zero. `available` is how many can leave on that day. */
export const notEnoughOnDay = z.strictObject({ day: Day, available: Count });
/** A movement cannot be cancelled, because its copies are in some collections now. */
export const copiesAssigned = z.strictObject({ copies: z.int().min(1), collections: InCollections });
/** A movement cannot be cancelled, because some of its copies went away later. `day` is the first one that would go below zero. */
export const leftLater = z.strictObject({ day: Day });
/** The collection takes only the cards of one game, of one expansion or of one custom set, and this card is not among them. */
export const cardNotAccepted = z.strictObject({ collectionId: CollectionId, name: z.string(), limit: z.enum(["game", "set", "customSet"]) });

/**
 * Some copies do not fit the new set of a collection, or the new list of a custom set. Nothing was saved. The screen shows them and asks:
 * on a yes it sends the same change again, with `leaving` equal to this `copies`.
 */
export const cardsDoNotFit = z.strictObject({
  copies: z.int().min(1),
  collections: z
    .array(
      z.strictObject({
        collectionId: CollectionId,
        name: z.string(),
        copies: z.int().min(1),
        /** At most 100 rows in all the collections together. The copies above count the others too. */
        rows: z
          .array(
            z.strictObject({
              holdingId: HoldingId,
              printing: PrintingBrief,
              version: Version,
              lang: CardLanguage,
              condition: Condition,
              rarityTells: RarityTells,
              copies: z.int().min(1),
            }),
          )
          .max(100),
      }),
    )
    .min(1),
});

/**
 * How many copies the person has agreed to let go, for the changes that can answer `cardsDoNotFit`. Zero is the first try. When some copies
 * have to go and they are not this number, for example because another window has added a card, the answer is `cardsDoNotFit` again with the
 * new list. When none has to go any more there is nothing to ask, and the change is saved.
 */
export const leaving = Count.default(0);

/** These can come from any operation, so no contract lists them. */
export const always = {
  /**
   * There is no session, it has ended, the account was deleted, or somebody else has signed in from another tab since the page was drawn.
   * A page that is opened goes to the login. A screen that is already open keeps what was typed, and asks for the password.
   * When somebody else has signed in it loads itself again (WU-22, step 2).
   */
  signedOut: nothing,
  /**
   * The request does not come from a page of the app, or the app was opened with an address that it does not accept: a name that is not in
   * `APP_ORIGIN`, or HTTPS from a proxy that does not pass its headers. See docs/backend/01-architecture.md, "Address of the app".
   */
  wrongOrigin: nothing,
  /** The input does not follow the contract. A screen that checks before sending never sees it. */
  invalidInput: z.strictObject({ issues: z.array(z.strictObject({ path: z.string(), issue: z.string() })) }),
  /** The database was busy with another change, also after some tries. Trying again is right. */
  busy: nothing,
  /** An error that nobody expected. The log has the rest under this reference. */
  unexpected: z.strictObject({ reference: z.uuid() }),
} as const;
