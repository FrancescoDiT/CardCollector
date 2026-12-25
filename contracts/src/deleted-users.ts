// Panel of the deleted users. Server: WU-53. Screens: WU-36.
// Here each input has a `userId`. The server takes it only from the administrator and only for a deleted account. An account gets here when its
// person deletes it, or when the administrator closes it (`accounts.close`).
// For any other person, and for the id of an open account or of nobody, the answer is `notFound`.
// Everything here only reads, except `reactivate` and `erase`. Names, amounts and files are in the language and currency of the administrator.

import { z } from "zod";
import { TypedPassword, mustWait, wrongPassword } from "./accounts.ts";
import { CustomSetBrief, PrintingBrief, RarityTells, Version } from "./cards-in-common.ts";
import { CollectionToChoose } from "./collections.ts";
import { fileRoute, reading, writing } from "./core.ts";
import { notFound } from "./errors.ts";
import { PhotoSize } from "./photos.ts";
import {
  Amount, CardLanguage, Condition, Count, Day, HoldingId, LocalName, Moment, MovementId, MovementKind, PageNumber, pageOf, PhotoId, SearchText, Total,
  TypedAmount, UserId,
} from "./values.ts";

const OneUser = z.strictObject({ userId: UserId });
const OnePage = z.strictObject({ userId: UserId, page: PageNumber });

// ---------- the list ----------

/** Every deleted user, the last one first, with the copies and what they are worth. There are few, so there are no pages. */
export const list = reading({
  name: "deletedUsers.list",
  who: "administrator",
  input: z.strictObject({}),
  output: z.strictObject({
    users: z.array(
      z.strictObject({
        userId: UserId,
        name: z.string(),
        deletedAt: Moment,
        copies: Count,
        /** As the nightly program computed it the last time. For who left today it can miss what they changed on the same day. */
        value: Total,
      }),
    ),
  }),
  errors: { notFound },
});

// ---------- the page of one user ----------

/** The top of the page of a deleted user: name, dates, value, and how many copies, cards and collections are kept. */
export const user = reading({
  name: "deletedUsers.user",
  who: "administrator",
  input: OneUser,
  output: z.strictObject({
    userId: UserId,
    name: z.string(),
    registeredAt: Moment,
    deletedAt: Moment,
    copies: Count,
    /** Different cards. Two finishes or two languages of one card count once. */
    cards: Count,
    collections: Count,
    /** With the prices of today, like the rows of `deletedUsers.cards`. */
    value: Total,
  }),
  errors: { notFound },
});

/** The cards of a deleted user, the most valuable first, with the photos. They can be searched by name, code and set. */
export const cards = reading({
  name: "deletedUsers.cards",
  who: "administrator",
  live: true,
  input: OnePage.extend({ search: SearchText.default("") }),
  output: pageOf(
    z.strictObject({
      holdingId: HoldingId,
      printing: PrintingBrief,
      rarityTells: RarityTells,
      version: Version,
      lang: CardLanguage,
      condition: Condition,
      copies: z.int().min(1),
      /** All these copies, today. */
      value: Amount.nullable(),
      /** Names of the collections that hold some of these copies. */
      collections: z.array(z.string()),
      /** From the oldest. The addresses are those of `deletedUsers.photo`. */
      photos: z.array(PhotoId),
    }),
  ),
  errors: { notFound },
});

/** The collections of a deleted user in the order they were made, with the set that each one completes. The pages of the binder are only in the file with everything. */
export const collections = reading({
  name: "deletedUsers.collections",
  who: "administrator",
  live: true,
  input: OnePage,
  output: pageOf(
    CollectionToChoose.extend({
      description: z.string(),
      createdAt: Moment,
      copies: Count,
      value: Total,
    }),
  ),
  errors: { notFound },
});

/** The custom sets of a deleted user in the order they were made, with how many of their cards the user has. */
export const customSets = reading({
  name: "deletedUsers.customSets",
  who: "administrator",
  live: true,
  input: OnePage,
  output: pageOf(
    CustomSetBrief.extend({
      description: z.string(),
      createdAt: Moment,
      cards: Count,
      /** Cards of the set with at least one copy, in any collection or in none. */
      owned: Count,
    }),
  ),
  errors: { notFound },
});

/** What a deleted user did, the last day first. Also for the cards without copies any more. */
export const movements = reading({
  name: "deletedUsers.movements",
  who: "administrator",
  live: true,
  input: OnePage,
  output: pageOf(
    z.strictObject({
      movementId: MovementId,
      day: Day,
      kind: MovementKind,
      card: LocalName,
      /** Above zero when copies came in, below when they went out. */
      change: z.int(),
      /** Paid for one copy, converted into the currency of the administrator with the rate of that day. Null when nobody wrote it. */
      price: TypedAmount.nullable(),
    }),
  ),
  errors: { notFound },
});

// ---------- files ----------

/** A photo that a deleted user took of a card, small for the row or large in its own tab. It is the same file that the user saw. */
export const photo = fileRoute({
  name: "deletedUsers.photo",
  who: "administrator",
  method: "GET",
  path: "/api/deleted-users/{userId}/photos/{photoId}/{size}",
  returns: ["image/jpeg"],
  input: z.strictObject({ userId: UserId, photoId: PhotoId, size: PhotoSize }),
  errors: { notFound },
});

/** Everything that a deleted user recorded, in the same file that the user could download, with the user name in its name. The photos are not in it. */
export const exportAll = fileRoute({
  name: "deletedUsers.exportAll",
  who: "administrator",
  method: "GET",
  path: "/api/deleted-users/{userId}/export/everything",
  returns: ["application/json"],
  input: OneUser,
  errors: { notFound },
});

/** The cards of a deleted user as a table for a spreadsheet, with the words, the separators and the commas of the language of the administrator. */
export const exportCards = fileRoute({
  name: "deletedUsers.exportCards",
  who: "administrator",
  method: "GET",
  path: "/api/deleted-users/{userId}/export/cards",
  returns: ["text/csv"],
  input: OneUser,
  errors: { notFound },
});

// ---------- the two changes ----------

/** Gives the account back. The person signs in with the same name and password and finds everything as it was, but has to turn the calendar on again. */
export const reactivate = writing({
  name: "deletedUsers.reactivate",
  who: "administrator",
  // The page behind is the one of this user, which is not in the panel any more. The screen goes to the list, which is read again.
  redraws: false,
  input: OneUser,
  output: z.strictObject({}),
  errors: { notFound },
});

/** Erases a deleted user for good, with every card, collection, movement and photo. It cannot be undone, so it asks for the password of the administrator every time. */
export const erase = writing({
  name: "deletedUsers.erase",
  who: "administrator",
  redraws: false,
  input: OneUser.extend({ password: TypedPassword }),
  output: z.strictObject({}),
  errors: { notFound, wrongPassword, mustWait },
});
