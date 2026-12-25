// Catalogue and search. Server: WU-43. Screens: WU-28, WU-33, WU-34, WU-37.
// Every search has the same rule for the words. Each word has to be in a name or in a printed code, in any language. Accents, apostrophes,
// dots, colons, capital letters and separators do not count, and neither do the zeros in front of a number. A word made only of digits looks at the
// number of the card, and not at the total after the slash.

import { z } from "zod";
import { CustomSetBrief, PricedVersions, PrintingBrief, SetBrief } from "./cards-in-common.ts";
import { CollectionBrief } from "./collections.ts";
import { reading } from "./core.ts";
import { notFound } from "./errors.ts";
import {
  Amount, CardLanguage, CollectionId, Count, CustomSetId, GameScope, line, LocalName, PAGE_SIZE, pageOf, PrintingId, SearchText, SetId,
} from "./values.ts";

/** A text without a word, for example "-", finds nothing and is not an error. */
const Query = SearchText.min(1);

// ---------- choosing a card ----------

/** After these pages another word finds a card sooner than another page. */
export const SEARCH_PAGES = 20;

/** The most cards that "Add all" takes at once. */
export const ALL_AT_ONCE = 500;

/** A card of the catalogue, owned or not, as a search shows it. */
export const FoundCard = PrintingBrief.extend({
  /** The name in the other language of the interface, when the card has one and it is different. */
  otherName: LocalName.nullable(),
  artist: z.string().nullable(),
  /** Price of the cheapest version. Null when none has a price. */
  lowest: Amount.nullable(),
  /** The card has more than one version, so the screen writes "from" before the price. */
  manyVersions: z.boolean(),
  /** Copies of the person, in every version, language and condition. */
  copies: Count,
  /** Wishes of the person for this card. */
  wishes: Count,
  /** One of its versions has a price alert of the person. */
  alert: z.boolean(),
});

/** Finds cards in the whole catalogue, owned or not, by both names and by code. It is the search that picks a card for a new copy, a wish or a price alert. */
export const search = reading({
  name: "catalogue.search",
  live: true,
  input: z.strictObject({
    query: Query,
    game: GameScope,
    /** Only the cards that this collection takes: those of its game, of its expansion or of its custom set. */
    collectionId: CollectionId.nullable().default(null),
    page: z.int().min(1).max(SEARCH_PAGES).default(1),
  }),
  /** `total` counts everything that was found, `pages` only the pages that can be asked. */
  output: pageOf(FoundCard).extend({
    /** Found in the games that are not the chosen one. The screen offers to look there too. */
    elsewhere: Count,
  }),
  errors: { notFound },
});

/**
 * The search in the window of a custom set, where many cards are chosen one after the other. What was found by name or by code comes first, and is what "Add all" takes.
 * What has some of the words only in its expansion, its rarity or its artist is listed apart.
 */
export const searchForSet = reading({
  name: "catalogue.searchForSet",
  live: true,
  input: z.strictObject({
    query: Query,
    /** Its cards come first. The other games stay in the list, because a custom set can mix them. */
    game: GameScope,
  }),
  output: z.strictObject({
    /** "details" when no name and no code has the words. Then the cards of the second list take the place of the first one. */
    foundBy: z.enum(["name", "details"]),
    total: Count,
    items: z.array(FoundCard).max(PAGE_SIZE),
    /** Every card found, for "Add all" and "Take out all". Null over 500: the screen asks for one more word. */
    all: z.array(PrintingId).max(ALL_AT_ONCE).nullable(),
    /** The second list, only as long as there is room for it after the first one. */
    around: z.strictObject({ total: z.int().min(1), items: z.array(FoundCard).min(1).max(PAGE_SIZE) }).nullable(),
  }),
});

/** Some cards by their ids, from the oldest expansion and in the order of the numbers. The window of a custom set asks for them after "Add all". A card that is not in the catalogue any more is left out. */
export const cards = reading({
  name: "catalogue.cards",
  live: true,
  input: z.strictObject({ printingIds: z.array(PrintingId).min(1).max(ALL_AT_ONCE) }),
  output: z.strictObject({ cards: z.array(FoundCard).max(ALL_AT_ONCE) }),
});

/** One card with its versions, their prices of today and the languages it is known in. For the forms where a version is chosen. */
export const versions = reading({
  name: "catalogue.versions",
  live: true,
  input: z.strictObject({ printingId: PrintingId }),
  output: z.strictObject({
    card: FoundCard,
    versions: PricedVersions,
    /** Italian and English first. A form offers every language all the same, because the sources do not know them all. */
    languages: z
      .array(
        z.strictObject({
          lang: CardLanguage,
          /** The code printed on the card in this language, when it is known. */
          code: z.string().nullable(),
          picture: z.boolean(),
        }),
      )
      .max(CardLanguage.options.length),
  }),
  errors: { notFound },
});

/**
 * The cards with a printed code, in any language: "LOB-IT005", "LDD-I003", "MEW 199/165". There is more than one when the same code was printed in more rarities.
 * The quick entry reads the rest of the line by itself, and sends only the code.
 */
export const byCode = reading({
  name: "catalogue.byCode",
  live: true,
  input: z.strictObject({
    /** What comes before the dash or the space: "LOB", "MEW". */
    set: line(40),
    /** What comes after it: "IT005", "199/165". Null when nothing does. */
    number: line(40).nullable(),
  }),
  output: z.strictObject({
    /** False when no set and no card has this first part. With true and no cards, the number is the wrong part. */
    knownSet: z.boolean(),
    /** Of every game, because the screen says when the card is of a game that is not the chosen one. */
    cards: z.array(FoundCard.extend({ versions: PricedVersions })).max(40),
  }),
});

// ---------- the search of everything ----------

/** A row of the panel that opens with Command K. */
export const PanelCard = PrintingBrief.extend({ copies: Count });
export const PanelCustomSet = CustomSetBrief.extend({ cards: Count });
export const PanelCollection = CollectionBrief.extend({ copies: Count });

/**
 * Finds cards, expansions, custom sets and collections for the panel that opens with Command K. Every game is looked at, and the chosen one comes first.
 * Saved filters, pages and actions are found in the browser, which has them already.
 */
export const everything = reading({
  name: "catalogue.everything",
  live: true,
  input: z.strictObject({ query: Query, game: GameScope }),
  output: z.strictObject({
    owned: z.array(PanelCard).max(6),
    /** Owned cards of the chosen game with these words, as many as the card list shows. Over 6 the panel offers to open the list. */
    inList: Count,
    others: z.array(PanelCard).max(4),
    sets: z.array(SetBrief).max(4),
    customSets: z.array(PanelCustomSet).max(4),
    collections: z.array(PanelCollection).max(4),
  }),
});

/** The last things opened from the panel, as they are now and in the same order. The browser remembers only which ones they were. What was deleted meanwhile is left out. */
export const opened = reading({
  name: "catalogue.opened",
  live: true,
  input: z.strictObject({
    things: z
      .array(
        z.discriminatedUnion("kind", [
          z.strictObject({ kind: z.literal("card"), printingId: PrintingId }),
          z.strictObject({ kind: z.literal("set"), setId: SetId }),
          z.strictObject({ kind: z.literal("customSet"), customSetId: CustomSetId }),
          z.strictObject({ kind: z.literal("collection"), collectionId: CollectionId }),
        ]),
      )
      .min(1)
      .max(5),
  }),
  output: z.strictObject({
    things: z
      .array(
        z.discriminatedUnion("kind", [
          z.strictObject({ kind: z.literal("card"), card: PanelCard }),
          z.strictObject({ kind: z.literal("set"), set: SetBrief }),
          z.strictObject({ kind: z.literal("customSet"), customSet: PanelCustomSet }),
          z.strictObject({ kind: z.literal("collection"), collection: PanelCollection }),
        ]),
      )
      .max(5),
  }),
});
