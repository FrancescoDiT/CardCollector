// Copies and movements. Server: WU-45. Screens: WU-27, WU-28, WU-33.
// A copy comes in or goes out with a movement, which has a day and a reason. The history is the list of the movements.
// Only a purchase has a price. The app keeps no register of the sales: "sale" is a reason to take copies away, like the others, and has no amount.

import { z } from "zod";
import { MAX_VERSIONS, PricedVersions, PrintingBrief, Version } from "./cards-in-common.ts";
import { CollectionBrief } from "./collections.ts";
import { reading, writing } from "./core.ts";
import { cardNotAccepted, copiesAssigned, futureDate, leftLater, notEnoughFree, notEnoughOnDay, notFound, nothing } from "./errors.ts";
import {
  Amount, ArrivalKind, CardLanguage, ChangeId, CollectionId, Condition, Count, Day, GameScope, HoldingId, ImportId, LocalName, Moment, Money, MovementId,
  MovementKind, Note, PAGE_SIZE, PageNumber, pageOf, PastDay, PrintingId, Quantity, Range, SearchText, Total, TypedAmount, VariantId, WaitingFrom, WishId,
} from "./values.ts";

// ---------- shapes used also by the page of a card ----------

/** The ways that take a copy away. */
export const DepartureKind = MovementKind.extract(["sale", "trade", "loss", "correction"]);

/** A kind of copy: one version of a card, in one language and condition. */
export const Copy = z.strictObject({
  holdingId: HoldingId,
  /** Its picture is the one in the language of the copy, when there is one. */
  printing: PrintingBrief,
  variantId: VariantId,
  /** Null when the card exists in one version only, so there is nothing to tell apart. */
  version: Version.nullable(),
  lang: CardLanguage,
  condition: Condition,
});

/** What was paid for one copy, as the person wrote it. It is converted with the rate of that day, not of today. */
export const MovementPrice = TypedAmount.extend({
  /** All the copies of the movement, in the currency of the person. */
  total: Amount.nullable(),
});

export const Movement = z.strictObject({
  movementId: MovementId,
  day: Day,
  kind: MovementKind,
  /** More than zero when the copies came in, less than zero when they went out. */
  change: z.int(),
  copy: Copy,
  note: z.string().nullable(),
  /** Only a purchase can have one. Null when nobody wrote it. */
  price: MovementPrice.nullable(),
});

/** A day to register something. Null is today, and the server knows which day it is. */
const DayOrToday = PastDay.nullable();

// ---------- the form that adds ----------

const FormOf = {
  printing: PrintingBrief,
  /** The name in the other language of the interface, when the card has one and it is different. */
  otherName: LocalName.nullable(),
  /** The languages that have a picture. The form shows the one of the language chosen for the copy, otherwise the one of `printing`. */
  pictures: z.array(CardLanguage).max(11),
  /** Copies of this card in every version, language and condition. */
  owned: Count,
  versions: PricedVersions,
  /** The collections that take this card, by name. Empty hides the field. */
  collections: z.array(CollectionBrief),
};

/** What the form needs to add copies of a card: its versions with the price of today, the collections that take it, the values to start from. The version to start from is the first one. */
export const form = reading({
  name: "copies.form",
  live: true,
  input: z.strictObject({ printingId: PrintingId }),
  output: z.strictObject({ ...FormOf, start: z.strictObject({ lang: CardLanguage, condition: Condition }) }),
  errors: { notFound },
});

/** The same form, already filled with what a wish says, for one copy. Without the wish the answer is `notFound`, and the page says that it was already used. */
export const wishForm = reading({
  name: "copies.wishForm",
  input: z.strictObject({ wishId: WishId }),
  output: z.strictObject({
    ...FormOf,
    start: z.strictObject({
      /** The version of the wish, or the one that costs less. */
      variantId: VariantId,
      lang: CardLanguage,
      condition: Condition,
      /** A wish with a price and no kind is a purchase. Null when it has neither: the form then keeps the last kind that was used. */
      kind: ArrivalKind.nullable(),
      /** The price paid written in the wish, never its limit. The field shows it in this currency. */
      price: Money.nullable(),
      /** Null also when the collection of the wish does not take the card any more. */
      collectionId: CollectionId.nullable(),
      note: z.string().nullable(),
    }),
    /** The highest price that the person wanted to pay, only as a reminder. */
    limit: Amount.nullable(),
  }),
  errors: { notFound },
});

/** What each version of a card was worth on a day in the past. The form offers it and never writes it by itself. */
export const dayPrices = reading({
  name: "copies.dayPrices",
  live: true,
  input: z.strictObject({ printingId: PrintingId, day: Day }),
  output: z.strictObject({
    prices: z
      .array(
        z.strictObject({
          variantId: VariantId,
          /** Null when no price of that time is saved, and before the release. */
          price: Amount.nullable(),
          /** The day of this price, which can be some days earlier. */
          day: Day.nullable(),
        }),
      )
      .max(MAX_VERSIONS),
  }),
  errors: { notFound },
});

/** From another window the wish was already turned into a copy, removed, or changed to another card. Nothing was added. */
export const wishGone = nothing;

/**
 * Adds copies. When asked it also puts them in a collection, and takes away the wish that they satisfy.
 * The undo takes back all of it, and only these copies leave the collection.
 */
export const add = writing({
  name: "copies.add",
  undo: true,
  input: z
    .strictObject({
      variantId: VariantId,
      lang: CardLanguage,
      condition: Condition,
      quantity: Quantity,
      kind: ArrivalKind,
      day: DayOrToday.default(null),
      /** Paid for one copy, only with a purchase. */
      price: Money.nullable().default(null),
      note: Note.nullable().default(null),
      /** Null leaves the copies free. */
      collectionId: CollectionId.nullable().default(null),
      /** A wish is one copy, so the quantity is 1. */
      wishId: WishId.nullable().default(null),
    })
    .refine(({ kind, price }) => price === null || kind === "purchase", { path: ["price"] })
    .refine(({ wishId, quantity }) => wishId === null || quantity === 1, { path: ["quantity"] }),
  output: z.strictObject({ movementId: MovementId, holdingId: HoldingId, waitingFrom: WaitingFrom }),
  errors: { notFound, futureDate, cardNotAccepted, wishGone },
});

/** The list beside the form: what was added since one addition, the newest first. What was undone or cancelled is not there. */
export const justAdded = reading({
  name: "copies.justAdded",
  live: true,
  input: z.strictObject({
    /** The first addition made since the app was opened. The browser remembers it. */
    since: ChangeId,
  }),
  output: z.strictObject({
    /** Only the newest ones. The numbers below count them all. */
    items: z
      .array(
        z.strictObject({
          /** For the undo. */
          changeId: ChangeId,
          copy: Copy,
          copies: z.int().min(1),
          day: Day,
          /** One copy, today. */
          price: Amount.nullable(),
          /** The collection that this addition chose, as long as it still has copies of this kind. */
          collection: CollectionBrief.nullable(),
        }),
      )
      .max(200),
    copies: Count,
    value: Total,
    waitingFrom: WaitingFrom,
  }),
  errors: { notFound },
});

// ---------- the window that removes ----------

/** How many copies can go away on a day: not more than the free ones of today, nor than the ones owned on that day and on each later one. */
export const available = reading({
  name: "copies.available",
  live: true,
  input: z.strictObject({ holdingId: HoldingId, day: DayOrToday.default(null) }),
  output: z.strictObject({ free: Count, available: Count }),
  errors: { notFound },
});

/** Takes copies away, with a reason and a day. Only free copies can go. The undo brings them back. */
export const remove = writing({
  name: "copies.remove",
  undo: true,
  input: z.strictObject({ holdingId: HoldingId, quantity: Quantity, kind: DepartureKind, day: DayOrToday.default(null) }),
  output: z.strictObject({ movementId: MovementId, waitingFrom: WaitingFrom }),
  errors: { notFound, futureDate, notEnoughFree, notEnoughOnDay },
});

// ---------- the history ----------

const HistoryFilters = {
  game: GameScope,
  /** The words of a card, with the same rule as every other search. */
  search: SearchText.default(""),
  kind: MovementKind.nullable().default(null),
  /** Null is from the start. */
  days: Range.nullable().default(null),
};

/** All the rows of one file. In the list it stays under `lastDay`. */
export const ImportItem = z.strictObject({
  type: z.literal("import"),
  importId: ImportId,
  /** Null when the browser did not say it. */
  fileName: z.string().nullable(),
  importedAt: Moment,
  /** Rows that pass the filters, and all of them. Cancelling takes away all of them. */
  rows: z.int().min(1),
  allRows: z.int().min(1),
  /** Copies, first and last day of the rows that pass the filters. */
  copies: z.int(),
  firstDay: Day,
  lastDay: Day,
});

/** What came in and went out, day by day, the newest first. An imported file is one item. */
export const history = reading({
  name: "copies.history",
  live: true,
  input: z.strictObject({ ...HistoryFilters, page: PageNumber }),
  /** `total` counts the items, so a file counts as one. `rows` counts the movements. */
  output: pageOf(z.discriminatedUnion("type", [Movement.extend({ type: z.literal("movement") }), ImportItem])).extend({
    /** The days of this page. The rows of a file that is listed under another day are not counted here. */
    days: z.array(z.strictObject({ day: Day, copiesIn: Count, copiesOut: Count })).max(PAGE_SIZE),
    /** Everything that passes the filters. */
    rows: Count,
    copiesIn: Count,
    copiesOut: Count,
    /** True when nothing was ever registered in this game. An empty list with false means that the filters found nothing. */
    neverUsed: z.boolean(),
    waitingFrom: WaitingFrom,
  }),
});

/** The rows of one imported file, with the same filters as the history around it. */
export const importRows = reading({
  name: "copies.importRows",
  live: true,
  input: z.strictObject({ ...HistoryFilters, importId: ImportId, page: PageNumber }),
  output: pageOf(Movement),
  errors: { notFound },
});

/** Cancels a movement, as if it had never been registered. The undo registers it again, in its place. */
export const cancelMovement = writing({
  name: "copies.cancelMovement",
  undo: true,
  input: z.strictObject({ movementId: MovementId }),
  output: z.strictObject({ waitingFrom: WaitingFrom }),
  errors: { notFound, copiesAssigned, leftLater },
});

/** Some copies of the file were put in a collection, or went away later. Nothing was cancelled. */
export const importInUse = z.strictObject({
  /** Cards that stop it, the ones with more copies first. */
  cards: z
    .array(
      z.strictObject({
        printingId: PrintingId,
        name: LocalName,
        code: z.string(),
        lang: CardLanguage,
        condition: Condition,
        reason: z.enum(["assigned", "leftLater"]),
        /** Copies that are missing to cancel the file. */
        copies: z.int().min(1),
      }),
    )
    .min(1)
    .max(20),
  /** All of them, also the ones that are not in the list. */
  total: z.int().min(1),
});

/** Cancels all the movements of an imported file together, also the ones that a filter hides. The undo registers them again. */
export const cancelImport = writing({
  name: "copies.cancelImport",
  undo: true,
  input: z.strictObject({ importId: ImportId }),
  output: z.strictObject({ copies: Count, waitingFrom: WaitingFrom }),
  errors: { notFound, importInUse },
});
