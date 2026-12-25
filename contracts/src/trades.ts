// Duplicates to trade. Server: WU-50. Screens: WU-33.
// A duplicate is a free copy beyond the number to keep, which is in the settings. Copies in a collection count as kept, and are never offered.
// All the languages and conditions of a version count together, and the worst condition is offered first.

import { z } from "zod";
import { PrintingBrief, Version } from "./cards-in-common.ts";
import { reading, writing } from "./core.ts";
import { notFound } from "./errors.ts";
import { Amount, CardLanguage, Condition, Count, Game, GameScope, LocalName, PageNumber, pageOf, Total, VariantId } from "./values.ts";

/** The chosen language keeps only its copies. It is applied after choosing what to offer, so it never adds a copy. */
const filters = { game: GameScope, lang: CardLanguage.nullable().default(null) };

/** Some copies to offer, all of the same language and condition. */
const Offer = z.strictObject({
  lang: CardLanguage,
  condition: Condition,
  copies: z.int().min(1),
  /** One copy, today. */
  price: Amount.nullable(),
});

/** How many copies can be offered and what they are worth, with the languages to choose from. It also says why the list is empty. */
export const summary = reading({
  name: "trades.summary",
  input: z.strictObject(filters),
  output: z.strictObject({
    /** The copies offered are the ones with a price and the ones without. */
    value: Total,
    /** Different versions of a card. */
    versions: Count,
    /** Copies beyond the number to keep that are not offered, because they are in collections. In this game, whatever language is chosen. */
    blocked: Count,
    /** The languages of the copies offered in this game, whatever language is chosen. */
    languages: z.array(CardLanguage).max(11),
    /** Versions that would be offered now, but the person left them out. In this game, whatever language is chosen. */
    leftOut: Count,
    /** The person has some copies: in this game, and in any game. */
    owns: z.strictObject({ here: z.boolean(), anywhere: z.boolean() }),
  }),
});

/** The duplicates to offer, one row for each version of a card, the most valuable first. */
export const list = reading({
  name: "trades.list",
  live: true,
  input: z.strictObject({ ...filters, page: PageNumber }),
  output: pageOf(
    z.strictObject({
      /** Its picture is the one in the language of the first offer, when there is one. */
      printing: PrintingBrief,
      version: Version,
      /** Copies of this version, in every language and condition, and how many are not in a collection. */
      owned: z.int().min(1),
      free: z.int().min(1),
      /** The most worn first. */
      offers: z.array(Offer).min(1).max(100),
      /** Value of the copies offered that have a price. Null when none has one. */
      value: Amount.nullable(),
    }),
  ),
});

/** The versions that the person left out and that would be offered now, by name. They can be put back from here. */
export const leftOut = reading({
  name: "trades.leftOut",
  live: true,
  input: z.strictObject({ game: GameScope, page: PageNumber }),
  output: pageOf(z.strictObject({ printing: PrintingBrief, version: Version })),
});

/** All the duplicates by game and set, in the order of the numbers, for the text to copy and send to somebody. The browser writes the text. */
export const text = reading({
  name: "trades.text",
  live: true,
  input: z.strictObject(filters),
  output: z.strictObject({
    /** At most 5,000 lines in all the sets together. */
    sets: z
      .array(
        z.strictObject({
          game: Game,
          name: LocalName,
          lines: z
            .array(
              Offer.extend({
                name: LocalName,
                /** The code printed on the copy, in its language when it is known. */
                code: z.string(),
                version: Version,
              }),
            )
            .min(1)
            .max(5000),
        }),
      )
      .max(5000),
    /** What the lines are worth. */
    value: Total,
    /** Lines that did not fit. The screen says it, and asks to choose a game or a language. */
    left: Count,
  }),
});

/** Leaves a version of a card out of the duplicates, also when more copies arrive later. */
export const leaveOut = writing({
  name: "trades.leaveOut",
  undo: true,
  input: z.strictObject({ variantId: VariantId }),
  output: z.strictObject({}),
  errors: { notFound },
});

/** Puts a version that was left out back among the duplicates. When it is there already, nothing changes and there is nothing to take back. */
export const putBack = writing({
  name: "trades.putBack",
  undo: true,
  input: z.strictObject({ variantId: VariantId }),
  output: z.strictObject({}),
});
