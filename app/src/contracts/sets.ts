// Expansions, completion and releases. Server: WU-49. Screens: WU-31.
// An expansion has places: one for each number, or for each card in Yu-Gi-Oh!, where an old card has several codes in the same set.
// One owned copy fills a place, in any rarity, finish, edition, language and condition. The sets made by the person are in custom-sets.ts.

import { z } from "zod";
import { PrintingBrief, Progress, RarityTells, SetBrief, Version } from "./cards-in-common.ts";
import { CollectionBrief } from "./collections.ts";
import { reading, writing } from "./core.ts";
import { notFound, nothing } from "./errors.ts";
import { Amount, Count, GameScope, LocalName, PageNumber, pageOf, SearchText, SetId, Total, WishId } from "./values.ts";

// ---------- shapes ----------

/** An expansion as a row of a list. */
export const SetRow = SetBrief.extend({
  /** There is a picture of its logo, see `images.set`. A row shows the logo, otherwise the symbol, otherwise the code. */
  logo: z.boolean(),
  /** The series of a Pokémon set or the block of a Magic one, as the source writes it. */
  series: z.string().nullable(),
  /** With the copies that the person owns anywhere, in a collection or not. */
  progress: Progress,
  /** The person asked for a notice on the day of the release. */
  reminder: z.boolean(),
});

/**
 * What a complete set means. "place" is one copy for each place, whatever its version. "version" is one copy of every rarity, finish
 * and edition, so the same set has more places and costs more.
 */
export const CountBy = z.enum(["place", "version"]);

/** A card of an expansion or of a custom set, owned or missing. The two pages draw the same list. */
export const ChecklistRow = z.strictObject({
  /** The card to show. When a place of an expansion has more than one rarity: the most precious that is owned, or the cheapest to buy. */
  printing: PrintingBrief,
  /** The version to open, chosen in the same way. Only with `countBy` equal to "version" the row is about this one alone, and writes it. */
  version: Version,
  rarityTells: RarityTells,
  /** Owned copies, wherever they are and in every language and condition. Zero is a missing card. */
  copies: Count,
  /** Value of the copies that have a price. Null when none has one. */
  value: Amount.nullable(),
  /** Price of the version, or of the cheapest one that fills the place. */
  lowest: Amount.nullable(),
  /**
   * The row is missing, but the person has something close to it. With "version": the same place in another version. In a custom set: the same card
   * of another set, number or rarity. Always false for an expansion counted by "place".
   */
  otherVersion: z.boolean(),
  /** Wishes that this card would fill, for the heart. The same ids go to `wishes.remove`. */
  wishIds: z.array(WishId).max(999),
});

// ---------- the list ----------

/** How many expansions are out and how many are still to come, for the line under the title. */
export const counts = reading({
  name: "sets.counts",
  input: z.strictObject({ game: GameScope }),
  output: z.strictObject({ released: Count, coming: Count }),
});

/** The expansions that are out, the newest first, or the ones still to come, the closest first and those without a date at the end. Each one says how many of its cards are owned. */
export const list = reading({
  name: "sets.list",
  live: true,
  input: z.strictObject({
    game: GameScope,
    part: z.enum(["released", "coming"]),
    /** Looks at the code, also the Italian one of a Yu-Gi-Oh! set ("LDD-I"), at the names and at the series, with the same rule for the words as every other search. */
    search: SearchText.default(""),
    /** Only the sets with an owned card. */
    ownedOnly: z.boolean().default(false),
    page: PageNumber,
  }),
  output: pageOf(SetRow),
});

/** The expansions with at least one owned card, the most complete first, and what their copies are worth. */
export const progress = reading({
  name: "sets.progress",
  live: true,
  input: z.strictObject({ game: GameScope, page: PageNumber }),
  output: pageOf(SetBrief.extend({ progress: Progress, value: Total })).extend({
    /** Owned copies without a price, in all these sets and not only on this page. */
    unpriced: Count,
  }),
});

// ---------- the page of an expansion ----------

/** The page of an expansion without its cards: names, dates, how many cards it has, and the collections that complete it. */
export const one = reading({
  name: "sets.one",
  input: z.strictObject({ setId: SetId }),
  output: SetRow.extend({
    /** The name in the other language of the interface, when the set has one and it is different. */
    otherName: LocalName.nullable(),
    /** The kind of a Magic set, as the source writes it: "expansion", "commander". Null in the other games. */
    type: z.string().nullable(),
    /** The total printed on the cards, when the set has secret cards after it. The places count them all. */
    printedTotal: z.int().min(1).nullable(),
    /**
     * An old Yu-Gi-Oh! set prints one card with several codes: how many codes there are, and how they begin, "LOB-", "LOB-E", "LOB-EN".
     * Its places are the different cards, so they are fewer. Null for every other set.
     */
    codes: z.strictObject({ count: z.int().min(1), prefixes: z.array(z.string()).min(2).max(20) }).nullable(),
    /** In the order they were made. When there is exactly one, a wish added from this page takes it. */
    collections: z.array(CollectionBrief),
  }),
  errors: { notFound },
});

/** How much of an expansion is owned, what the copies are worth, and what it would cost to buy the missing cards. */
export const completion = reading({
  name: "sets.completion",
  live: true,
  input: z.strictObject({ setId: SetId, countBy: CountBy.default("place") }),
  output: z.strictObject({
    progress: Progress,
    /** Every owned copy of the set, also the second and the third of the same card. */
    value: Total,
    /** One copy of each missing card, in its cheapest version. `priced` and `unpriced` together are the missing cards that have a name. */
    cost: Total,
    /** Some places can be filled by more than one rarity, and the page explains it. */
    severalRarities: z.boolean(),
  }),
  errors: { notFound },
});

/** The cards of an expansion in the order of their numbers: all of them, the owned ones or the missing ones. */
export const checklist = reading({
  name: "sets.checklist",
  live: true,
  input: z.strictObject({
    setId: SetId,
    countBy: CountBy.default("place"),
    show: z.enum(["all", "owned", "missing"]).default("all"),
    page: PageNumber,
  }),
  output: pageOf(ChecklistRow).extend({
    /** For the buttons, whatever is shown. `toWish` are the missing cards without a wish: with none of them the button that adds them all is off. */
    counts: z.strictObject({ all: Count, owned: Count, missing: Count, toWish: Count }),
  }),
  errors: { notFound },
});

/** The missing cards of an expansion, all together, for the text to copy and send to somebody. */
export const missing = reading({
  name: "sets.missing",
  live: true,
  input: z.strictObject({ setId: SetId, countBy: CountBy.default("place") }),
  output: z.strictObject({
    cards: z
      .array(
        z.strictObject({
          number: z.string(),
          name: LocalName,
          /** In English, as the source writes it. */
          rarity: z.string().nullable(),
          /** With "place" any version will do, and the text does not name it. */
          version: Version,
          lowest: Amount.nullable(),
        }),
      )
      // More than the versions of the largest set, The List of Magic, which has about 5,800.
      .max(10_000),
  }),
  errors: { notFound },
});

/** Puts on the wishlist every missing card of an expansion that is not there yet, in the order of the numbers. When exactly one collection completes the set, the wishes are for it. */
export const wishMissing = writing({
  name: "sets.wishMissing",
  undo: true,
  input: z.strictObject({ setId: SetId, countBy: CountBy.default("place") }),
  /** Zero when every missing card was already on the wishlist. Then nothing changed, and there is nothing to undo. */
  output: z.strictObject({ added: Count }),
  errors: { notFound },
});

// ---------- the reminder ----------

/** The set is already out, so there is no day to wait for. */
export const alreadyReleased = nothing;

/** Asks for a notice on the day an expansion comes out, or takes the request back. It works also when the notices of that game are off, and it follows the date when it moves. */
export const remind = writing({
  name: "sets.remind",
  undo: true,
  input: z.strictObject({ setId: SetId, on: z.boolean() }),
  output: z.strictObject({}),
  errors: { notFound, alreadyReleased },
});
