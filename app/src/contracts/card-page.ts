// Page of a card. Server: WU-46. Screens: WU-27.
// One reading for each block of the page, so a slow one does not hold the others. The page is about one printing: a card in one expansion.

import { z } from "zod";
import { MAX_VERSIONS, PrintingBrief, Version } from "./cards-in-common.ts";
import { CollectionBrief } from "./collections.ts";
import { Copy, Movement } from "./copies.ts";
import { reading } from "./core.ts";
import { notFound } from "./errors.ts";
import { Photo } from "./photos.ts";
import { PlaceBrief } from "./places.ts";
import { Amount, CardLanguage, Condition, Count, Day, HoldingId, LocalName, PageNumber, pageOf, PrintingId, Range, Total, VariantId } from "./values.ts";
import { AlertState } from "./wishes.ts";

const input = z.strictObject({ printingId: PrintingId });

// ---------- head ----------

/** Text of the source, in English. The screen translates the words that it knows and shows the others as they are. */
const word = z.string().nullable();

/** What only one game has. A null is a value that this card does not have, and its line is not shown. */
export const Facts = z.discriminatedUnion("game", [
  z.strictObject({
    game: z.literal("yugioh"),
    type: word,
    race: word,
    attribute: word,
    /** The stars of a monster, or the arrows of a Link monster. */
    level: z.strictObject({ kind: z.enum(["level", "rank", "link"]), value: z.int().min(0) }).nullable(),
    /** "?" when the card says so. */
    attack: z.string().nullable(),
    /** Null for a Link monster, which has none. */
    defence: z.string().nullable(),
  }),
  z.strictObject({ game: z.literal("pokemon"), type: word, stage: word, hp: z.int().min(1).nullable(), energies: z.array(z.string()).max(11) }),
  z.strictObject({
    game: z.literal("magic"),
    type: word,
    /** As the source writes it, "{2}{R}{R}". */
    manaCost: z.string().nullable(),
    /** Not always a number, for example "1+*". */
    power: z.string().nullable(),
    toughness: z.string().nullable(),
  }),
]);

/** What the card is: names, facts, pictures and versions, and whether the person wants it or watches its price. */
export const head = reading({
  name: "cardPage.head",
  input,
  output: z.strictObject({
    printing: PrintingBrief,
    /** The name in the other language of the interface, when the card has one and it is different. */
    otherName: LocalName.nullable(),
    /** The languages that have a picture. With Italian and English the page offers the choice. */
    pictures: z.array(CardLanguage).max(11),
    artist: z.string().nullable(),
    facts: Facts,
    /** Every version, in the usual order. */
    versions: z
      .array(
        z.strictObject({
          ...Version.shape,
          /** Copies of this version in every language and condition. */
          copies: Count,
          /** The state of its alert, see wishes.ts. Null without one. */
          alert: AlertState.nullable(),
        }),
      )
      .min(1)
      .max(MAX_VERSIONS),
    /** The version to open when the address does not name one: the first that is owned, otherwise the first. */
    firstVersion: VariantId,
    /** How many times the card is in the wishlist, in any version. */
    wishes: Count,
  }),
  errors: { notFound },
});

// ---------- prices ----------

/** The price of each version, and for the owned ones the prices of a period. The history is kept only for owned cards. */
export const prices = reading({
  name: "cardPage.prices",
  live: true,
  input: z.strictObject({ printingId: PrintingId, days: Range }),
  output: z.strictObject({
    versions: z
      .array(
        z.strictObject({
          variantId: VariantId,
          /** Today. */
          price: Amount.nullable(),
          /** Null for a version without copies and for one without a price. */
          history: z
            .strictObject({
              /** One for each saved day, the oldest first. Never before the release. */
              points: z.array(z.strictObject({ day: Day, price: Amount })).min(1).max(367),
              low: Amount,
              high: Amount,
              /** From the first point to the last, 0.12 is twelve per cent more. Null with one point only. */
              change: z.number().nullable(),
              /** The day of the first point is the first of the period, or the release of the card, or only the first day with a saved price since this person has had a copy. */
              startsWith: z.enum(["period", "release", "firstPrice"]),
            })
            .nullable(),
        }),
      )
      .min(1)
      .max(MAX_VERSIONS),
  }),
  errors: { notFound },
});

// ---------- owned copies ----------

/** The owned copies of the card, by version, language and condition, with their value and where they are. */
export const copies = reading({
  name: "cardPage.copies",
  input,
  output: z.strictObject({
    copies: Count,
    free: Count,
    value: Total,
    /** By version, language and condition, so a row stays in its place when its number changes. Empty when no copy is owned. */
    holdings: z
      .array(
        z.strictObject({
          holdingId: HoldingId,
          version: Version,
          lang: CardLanguage,
          condition: Condition,
          copies: z.int().min(1),
          free: Count,
          /** All these copies, today. */
          value: Amount.nullable(),
          /** What one of these copies had cost, on average. Null when no price is recorded for them. The rule is the one of the analytics (WU-45, step 13). */
          averagePaid: Amount.nullable(),
          /** Where the free copies are. */
          place: PlaceBrief.extend({ note: z.string().nullable() }).nullable(),
          /** The collections with some of these copies, by name, and where each one is. */
          collections: z.array(CollectionBrief.extend({ copies: z.int().min(1), place: PlaceBrief.nullable() })),
          photos: z.array(Photo),
        }),
      )
      .max(500),
    /**
     * The kinds of copy of this card that the person does not own any more and that still have photos, in the same order. Nothing else shows those photos.
     * When a copy of that kind is there again, they are in its row above.
     */
    past: z.array(z.strictObject({ holdingId: HoldingId, version: Version, lang: CardLanguage, condition: Condition, photos: z.array(Photo).min(1) })).max(500),
    /** The collections that take this card, by name, for the control that puts copies in. */
    takenBy: z.array(CollectionBrief),
    /** False when the person has no collection yet, so the page offers to make one. */
    hasCollections: z.boolean(),
  }),
  errors: { notFound },
});

// ---------- movements and other printings ----------

/** The movements of the card in every version, the newest first, also of copies that are gone. */
export const movements = reading({
  name: "cardPage.movements",
  live: true,
  input: z.strictObject({ printingId: PrintingId, page: PageNumber }),
  output: pageOf(Movement.extend({ copy: Copy.omit({ printing: true }) })),
  errors: { notFound },
});

/**
 * The same card in other expansions, numbers and rarities, the newest first, with how many copies are owned.
 * The source of Pokémon does not say which cards are the same, so there they are the ones with the same English name.
 */
export const otherPrintings = reading({
  name: "cardPage.otherPrintings",
  live: true,
  input: z.strictObject({ printingId: PrintingId, page: PageNumber }),
  output: pageOf(
    z.strictObject({
      printing: PrintingBrief,
      /** Its first version, today. */
      price: Amount.nullable(),
      copies: Count,
    }),
  ),
  errors: { notFound },
});
