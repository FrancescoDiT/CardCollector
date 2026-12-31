// How a card, a set and a version look in every list. The screens share the same blocks, so the answers share the same shapes.

import { z } from "zod";
import { Amount, CardId, CardLanguage, Count, CustomSetId, Day, Edition, Finish, Game, LocalName, PrintingId, SetId, VariantId } from "./values.ts";

// ---------- a set ----------

/** An expansion, in few words. */
export const SetBrief = z.strictObject({
  setId: SetId,
  game: Game,
  /** Printed code, "LOB". Some sets have none. */
  code: z.string().nullable(),
  name: LocalName,
  /** Null when the source does not know it yet. */
  releasedOn: Day.nullable(),
  /** There is a picture of its symbol, see `images.set`. Without one the screen writes the code. For Magic it has one colour, and takes the one of the text. */
  symbol: z.boolean(),
});

/** A custom set of the person, in few words. The games are those of its cards, in the usual order. */
export const CustomSetBrief = z.strictObject({ customSetId: CustomSetId, name: z.string(), games: z.array(Game).max(3) });

/**
 * How far a set is. `places` counts also the `unknown` ones, the cards that the source counts and does not list yet.
 * Nobody knows which ones they are, so the screen says only how many. With an unknown place, or with no place at all, the set is never called complete.
 */
export const Progress = z.strictObject({ have: Count, places: Count, unknown: Count });

// ---------- a card ----------

/**
 * The language of the picture to show, the first of these that exists:
 * - for an owned copy its own, then the one of the interface, then English;
 * - for a card still to get, the one that a wish asks for, then the one of new cards in the settings, then English. It is a missing place, a row
 *   of a checklist, a card of a custom set, a wish, an alert;
 * - everywhere else the one of the interface, then English.
 *
 * Null when none exists: the screen draws a front with the name, the code of the set, the number and the colour of the game.
 * The address of a picture is in `images.card`.
 */
export const Picture = z.strictObject({ lang: CardLanguage }).nullable();

/** One card in one expansion, with its number and rarity. It says nothing about finish, edition, language or condition. */
export const PrintingBrief = z.strictObject({
  printingId: PrintingId,
  cardId: CardId,
  game: Game,
  name: LocalName,
  set: SetBrief,
  /** Number inside the set: "LOB-EN001", "118". For Pokémon with the total of the set, when the source has it: "199/165". */
  number: z.string(),
  /**
   * The code to show, "LOB-IT001" or "MEW 199/165": the printed one in the language of the interface when it is known, otherwise built from set and number.
   * In a row about a copy, or about copies of one language, the one of that language comes first.
   */
  code: z.string(),
  /** As the source writes it, in English. `tier` goes from 1, common, to 5, and only serves to style and sort. */
  rarity: z.strictObject({ code: z.string(), name: z.string(), tier: z.int().min(1).max(5) }).nullable(),
  picture: Picture,
});

/** The code alone does not say which card it is, because another one has the same code in a different rarity. So the screen writes the rarity too. */
export const RarityTells = z.boolean();

/** What to write on a card to tell it from another one with the same picture: the code of its set, its number, its rarity, or finish, edition and stamp. */
export const Tells = z.array(z.enum(["set", "number", "rarity", "version"])).max(4);

// ---------- a version ----------

/**
 * What tells two versions of the same printing apart. `detail` is a stamp or a pattern as the source writes it, "set-logo" or "cosmos", and is
 * empty for most cards. A screen never writes it as it is: one function turns it into words (WU-43, step 7).
 */
export const Version = z.strictObject({
  variantId: VariantId,
  finish: Finish,
  edition: Edition,
  detail: z.string(),
  size: z.enum(["standard", "jumbo"]),
});

/** A version with its price of today in the currency of the person. Null is "no price", and is never zero. */
export const PricedVersion = Version.extend({ price: Amount.nullable() });
/** More than any card has. */
export const MAX_VERSIONS = 60;
/** All the versions of a card, in the same order on every screen. The first one is where a form starts from. */
export const PricedVersions = z.array(PricedVersion).min(1).max(MAX_VERSIONS);
