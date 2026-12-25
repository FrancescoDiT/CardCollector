// Overview, the first page. Server: WU-51. Screens: WU-32.
// Every block of the page is a reading of its own, because each one waits behind its own placeholder.
// They use the same price, the same names and the same period as the analytics, so the two pages never say two different things.

import { z } from "zod";
import { Freshness, Growth } from "./analytics.ts";
import { PrintingBrief, Progress, SetBrief } from "./cards-in-common.ts";
import { OwnedCard } from "./cards.ts";
import { CollectionBrief } from "./collections.ts";
import { reading } from "./core.ts";
import { AlertNotice, WishNotice } from "./notices.ts";
import { Amount, CardLanguage, Count, Day, Game, GameScope, HoldingId, Range, Total } from "./values.ts";

/** Most of the blocks ask this. */
const Scope = z.strictObject({ game: GameScope });
/** Two blocks are on the page only when one game is chosen in the header. With all the games, `games` is in their place. */
const OneGame = z.strictObject({ game: Game });

/** What the overview knows first: with no copies it shows the first steps, and with none of the chosen game a way to the others. */
export const binder = reading({
  name: "overview.binder",
  input: Scope,
  output: z.strictObject({ copies: Count, /** Different cards. */ cards: Count, copiesOfOtherGames: Count }),
});

/** The value of today with its chart, the copies, and what was added in the period. */
export const value = reading({
  name: "overview.value",
  live: true,
  input: z.strictObject({ game: GameScope, days: Range }),
  output: z.strictObject({
    value: Total,
    copies: Count,
    cards: Count,
    /** Copies in no collection. */
    free: Count,
    inCollections: Count,
    /** Copies added after the evening of `base`. On the first day of a binder also the ones of that day. */
    added: Count,
    /** The evening that the chart starts from. */
    base: Day,
    /** True when the history is shorter than the period, so the screen says the day and not "in 30 days". */
    clipped: z.boolean(),
    growth: Growth,
    /** One point is the first day: the screen shows the value and no chart. The last point is the value of now. A null is an evening with copies and no price. */
    points: z.array(z.strictObject({ day: Day, value: Amount.nullable() })).min(1).max(366),
    ...Freshness,
  }),
});

/** One tile for each game, with its card of the highest price, for one copy. Always all three. */
export const games = reading({
  name: "overview.games",
  input: z.strictObject({}),
  output: z.strictObject({
    games: z
      .array(
        z.strictObject({
          game: Game,
          copies: Count,
          value: Total,
          /** The value of the last 90 days, for the small line. Only to draw, so it has no days, and the evenings with copies and no price are left out. */
          line: z.array(Amount).max(91),
          top: z.strictObject({ printing: PrintingBrief, lang: CardLanguage }).nullable(),
        }),
      )
      .length(Game.options.length),
  }),
});

/** The nine kinds of copy with the highest price of one copy, for the page of the binder. The same card can be there twice, in two languages. */
export const topCards = reading({
  name: "overview.topCards",
  input: Scope,
  output: z.strictObject({
    /** Cards without a price fill the pockets left, so a binder without prices has a page too. */
    items: z.array(z.strictObject({ holdingId: HoldingId, printing: PrintingBrief, lang: CardLanguage, price: Amount.nullable() })).max(9),
  }),
});

/** The price alerts and the wishes that deserve a look, the alerts first, six in all. Without any, the block is not on the page. */
export const lookAt = reading({
  name: "overview.lookAt",
  input: Scope,
  output: z.strictObject({
    /** The same lines as in the bell. Opening one sends its `key` to `notices.markRead`. */
    alerts: z.array(AlertNotice).max(6),
    /** One line for each card, however many copies are wanted. */
    wishes: z.array(WishNotice).max(6),
  }),
});

/** The last twelve cards registered and still owned. It follows the moment of the registration, not the date given to the copy. */
export const lastAdded = reading({
  name: "overview.lastAdded",
  input: Scope,
  output: z.strictObject({ items: z.array(OwnedCard).max(12) }),
});

/** The first collections of the page of the collections, with the copies and the value of the chosen game. */
export const collections = reading({
  name: "overview.collections",
  input: Scope,
  output: z.strictObject({
    items: z.array(CollectionBrief.extend({ copies: Count, value: Total })).max(8),
    /** How many are not in `items`. */
    others: Count,
  }),
});

/** `cards` are the places of its page. Null when the source does not say them yet. */
const Release = SetBrief.extend({ cards: z.int().min(1).nullable() });

/** The expansions that came out last and the next ones, four and four. A narrow block shows three of each. */
export const releases = reading({
  name: "overview.releases",
  input: Scope,
  output: z.strictObject({
    /** The newest first. */
    out: z.array(Release).max(4),
    /** The nearest first. */
    coming: z.array(Release).max(4),
  }),
});

/** The expansions of one game that are nearest to complete, among the ones with at least one owned card. */
export const completion = reading({
  name: "overview.completion",
  input: OneGame,
  output: z.strictObject({
    /** The places are counted as in the page of the expansion, see sets.ts. */
    items: z.array(SetBrief.extend({ progress: Progress })).max(8),
    /** How many expansions have at least one card. */
    sets: Count,
  }),
});

/** The seven rarities with most copies, for one game. */
export const rarities = reading({
  name: "overview.rarities",
  input: OneGame,
  output: z.strictObject({
    /** The name is null for the cards that have no rarity in the source. */
    items: z.array(z.strictObject({ name: z.string().nullable(), copies: z.int().min(1) })).max(7),
  }),
});
