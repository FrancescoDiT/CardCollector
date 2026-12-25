// Wishlist and price alerts. Server: WU-50. Screens: WU-33.
// A wish is one copy still to get, with what is already known about it. Three copies of a card are three wishes, each with its own data.
// The limit of a wish belongs to that copy. An alert is another thing: it follows the price of a version of a card, owned or not.

import { z } from "zod";
import { MAX_VERSIONS, PricedVersion, PrintingBrief, Version } from "./cards-in-common.ts";
import { CollectionBrief } from "./collections.ts";
import { reading, writing } from "./core.ts";
import { cardNotAccepted, notFound, nothing } from "./errors.ts";
import {
  AlertId, Amount, ArrivalKind, CardLanguage, CollectionId, Condition, Count, Day, GameScope, Money, Note, PageNumber, pageOf, PrintingId, Total, TypedAmount,
  VariantId, WishId,
} from "./values.ts";

/** A price to wait for. Zero is refused, because no price ever goes below it. In the answers it is a `TypedAmount`, converted with the last rate. */
export const PriceLimit = Money.refine(({ amount }) => /[1-9]/.test(amount));

// ---------- a wish ----------

/** What can be said about a copy still to get. Only the card is needed, everything else can stay empty. */
const details = {
  /** Null is any version. */
  variantId: VariantId.nullable().optional(),
  /** Null is any language. */
  lang: CardLanguage.nullable().optional(),
  /** Null is any condition. */
  condition: Condition.nullable().optional(),
  /** The highest price to pay. It is not the price paid. */
  limit: PriceLimit.nullable().optional(),
  /** How the copy will arrive, when it is already known. */
  kind: ArrivalKind.nullable().optional(),
  /** What was paid for it. Only a purchase has a price, or a copy whose `kind` is not chosen yet. */
  paid: Money.nullable().optional(),
  /** Where the copy will go. It has to take the card. */
  collectionId: CollectionId.nullable().optional(),
  note: Note.nullable().optional(),
};
const onlyPurchase = ({ kind, paid }: { kind?: unknown; paid?: unknown }) => paid == null || kind == null || kind === "purchase";

export const Wish = z.strictObject({
  wishId: WishId,
  /** Its picture is the one in the language of the wish, when there is one. */
  printing: PrintingBrief,
  /** Which one it is among the wishes for the same card, from 1, and how many they are. The newest is the first. */
  copy: z.int().min(1),
  copies: z.int().min(1),
  /** The version asked for. Null is any version. */
  variantId: VariantId.nullable(),
  /** The version of the price of today, and the one that the link opens: the version asked for, or the cheapest one. */
  shown: z.strictObject({
    variantId: VariantId,
    /** Null when the card exists in one version only, so there is nothing to tell apart. */
    version: Version.nullable(),
    price: Amount.nullable(),
  }),
  lang: CardLanguage.nullable(),
  condition: Condition.nullable(),
  limit: TypedAmount.nullable(),
  /** The price of today is at the limit or below it. */
  within: z.boolean(),
  /** How much the price of today is above the limit, 0.12 is twelve per cent. Null when it is within, and without a limit or a price. */
  over: z.number().positive().nullable(),
  kind: ArrivalKind.nullable(),
  paid: TypedAmount.nullable(),
  /** Null also when the collection does not take the card any more. */
  collection: CollectionBrief.nullable(),
  note: z.string().nullable(),
  /** Copies of this card that the person already has, in any version. */
  owned: Count,
});

export const WishOrder = z.enum([
  /** The last one added first. */
  "added",
  /** The closest to its limit first, then the ones without a limit or a price. */
  "limit",
  /** The cheapest first, then the ones without a price. */
  "price",
  "name",
]);

// ---------- readings of the wishes ----------

/** How many wishes and alerts there are, for the two tabs. The numbers of all the games tell an empty list from an empty game. */
export const counts = reading({
  name: "wishes.counts",
  input: z.strictObject({ game: GameScope }),
  output: z.strictObject({
    wishes: z.strictObject({ here: Count, everywhere: Count }),
    alerts: z.strictObject({ here: Count, everywhere: Count }),
  }),
});

/** The wishes, one row for each copy, with the price of today and how far it is from the limit. With a card, only the wishes for that card. */
export const list = reading({
  name: "wishes.list",
  live: true,
  input: z.strictObject({
    game: GameScope,
    order: WishOrder.default("added"),
    /** For the heart in the page of a card. */
    printingId: PrintingId.nullable().default(null),
    page: PageNumber,
  }),
  output: pageOf(Wish),
});

/** What the whole wishlist costs today, and what the part within its limits costs. A wish without a price is counted beside the total. */
export const totals = reading({
  name: "wishes.totals",
  input: z.strictObject({ game: GameScope }),
  output: z.strictObject({ all: Total, within: Total }),
});

/** One wish with everything that was written in it, for the window that changes it. It can be opened from the message that appears after adding one. */
export const one = reading({
  name: "wishes.one",
  live: true,
  input: z.strictObject({ wishId: WishId }),
  output: z.strictObject({ wish: Wish }),
  errors: { notFound },
});

// ---------- writings of the wishes ----------

/** Adds a card to the wishlist, once for each copy wanted. What is left out stays empty. */
export const add = writing({
  name: "wishes.add",
  undo: true,
  input: z.strictObject({ printingId: PrintingId, copies: z.int().min(1).max(99).default(1), ...details }).refine(onlyPurchase, { path: ["paid"] }),
  output: z.strictObject({ wishIds: z.array(WishId).min(1).max(99) }),
  errors: { notFound, cardNotAccepted },
});

/**
 * Changes what is sent, and leaves the rest as it is. The card can change too: then a version that is not sent becomes any version,
 * and a collection that does not take the new card goes away.
 */
export const change = writing({
  name: "wishes.change",
  input: z.strictObject({ wishId: WishId, printingId: PrintingId.optional(), ...details }).refine(onlyPurchase, { path: ["paid"] }),
  output: z.strictObject({}),
  errors: { notFound, cardNotAccepted },
});

/** Adds one more wish with the same data, right after the ones for the same card, so the others do not move. */
export const oneMore = writing({
  name: "wishes.oneMore",
  undo: true,
  input: z.strictObject({ wishId: WishId }),
  output: z.strictObject({ wishId: WishId }),
  errors: { notFound },
});

/** Removes one or more wishes. The undo puts them back where they were. */
export const remove = writing({
  name: "wishes.remove",
  undo: true,
  input: z.strictObject({ wishIds: z.array(WishId).min(1).max(999) }),
  /** Fewer than asked when some were already gone. With none left the answer is `notFound`. */
  output: z.strictObject({ removed: z.int().min(1) }),
  errors: { notFound },
});

// ---------- price alerts ----------

export const AlertDirection = z.enum(["above", "below"]);

export const AlertState = z.enum([
  /** The price got there. The daily check of the prices has switched the alert off, so it says it once. */
  "reached",
  /** On, and the price is not there yet. */
  "waiting",
  /** On, but the version has no price today. */
  "noPrice",
  /** Switched off by the person. */
  "off",
]);

/** A version has one alert at most, for an amount above or below. */
export const Alert = z.strictObject({
  alertId: AlertId,
  printing: PrintingBrief,
  version: Version,
  direction: AlertDirection,
  threshold: TypedAmount,
  state: AlertState,
  /** The day it was reached and the price of that day, in the currency of the threshold. Null when it was not. */
  reached: z.strictObject({ on: Day, price: Money }).nullable(),
  /** Today. */
  price: Amount.nullable(),
  /** The price of today is at the threshold or beyond it. An alert made today can be past already: the next check of the prices says it. */
  past: z.boolean(),
  /**
   * Never less than zero, and null without a price. When the price is past: how far it went beyond the threshold, as a part of the threshold.
   * Otherwise: how much it still has to rise or fall, as a part of the price of today. 0.12 is twelve per cent.
   */
  gap: z.number().min(0).nullable(),
});

/** The alerts: first the reached ones, then the closest to their threshold, then those without a price and the ones switched off. */
export const alerts = reading({
  name: "wishes.alerts",
  live: true,
  input: z.strictObject({ game: GameScope, page: PageNumber }),
  output: pageOf(Alert),
});

/** What the window of an alert needs about a card: its versions, each with the price of today and its alert. */
export const alertForm = reading({
  name: "wishes.alertForm",
  live: true,
  input: z.strictObject({ printingId: PrintingId }),
  output: z.strictObject({
    printing: PrintingBrief,
    versions: z
      .array(
        PricedVersion.extend({
          /** Null when it has none. The window then makes a new one, otherwise it changes this. */
          alert: z.strictObject({ alertId: AlertId, direction: AlertDirection, threshold: TypedAmount, state: AlertState }).nullable(),
        }),
      )
      .min(1)
      .max(MAX_VERSIONS),
  }),
  errors: { notFound },
});

/** The version has no price today, so there is nothing to compare. */
export const noPrice = nothing;
/** This version already has an alert, for example made in another window. The window opens that one. */
export const alertExists = z.strictObject({ alertId: AlertId });

/** Asks to be told when the price of a version goes above or below an amount. Owning the card is not needed. */
export const createAlert = writing({
  name: "wishes.createAlert",
  input: z.strictObject({ variantId: VariantId, direction: AlertDirection, threshold: PriceLimit }),
  output: z.strictObject({ alertId: AlertId }),
  errors: { notFound, noPrice, alertExists },
});

/** Changes an alert, or switches it on and off. A new amount or direction switches it on again, unless `active` says no, and it starts waiting from the beginning. */
export const changeAlert = writing({
  name: "wishes.changeAlert",
  input: z.strictObject({
    alertId: AlertId,
    direction: AlertDirection.optional(),
    threshold: PriceLimit.optional(),
    active: z.boolean().optional(),
  }),
  output: z.strictObject({}),
  errors: { notFound },
});

/** Removes an alert. The undo puts it back as it was, unless a new one took its place. */
export const removeAlert = writing({
  name: "wishes.removeAlert",
  undo: true,
  input: z.strictObject({ alertId: AlertId }),
  output: z.strictObject({}),
  errors: { notFound },
});
