// Analytics. Server: WU-51. Screens: WU-32. The first page has its own readings in overview.ts.
// Every block of the page is a reading of its own, because each one waits behind its own placeholder.
// They all use the same price, the same names and the same period, so two blocks never say two different things.

import { z } from "zod";
import { PrintingBrief, SetBrief, Version } from "./cards-in-common.ts";
import { reading } from "./core.ts";
import { Amount, CardLanguage, Condition, Count, Day, Game, GameScope, MovementKind, Range, Total, WaitingFrom } from "./values.ts";

/** A change as a part of what was there before: 0.125 is +12.5%. */
const Ratio = z.number().min(-1);
/** A part of the whole, from 0 to 1. */
const Share = z.number().min(0).max(1);

/**
 * How much a value has changed. Null when there was nothing before, and also when it is ten times as much or more:
 * "+32,000%" over a start of a few euro says nothing, so the screen writes only the amount.
 */
export const Growth = Ratio.nullable();

// ---------- the period ----------

/** The last days, or two days chosen by hand. Days outside the history are moved inside it and never refused: the answer says which ones were used. */
export const Period = z.union([z.strictObject({ days: Range }), z.strictObject({ from: Day, to: Day })]);

/** What every block asks. */
const Question = z.strictObject({ game: GameScope, period: Period });

/** The days of the answer, both ends included. The movements counted are those after the evening of `base`. */
export const PeriodShown = z.strictObject({
  /** The first evening with a saved value of this person, so the sentence is "your history starts on". The prices can be older. Nothing goes before it. */
  first: Day,
  from: Day,
  to: Day,
  /** The evening that everything is compared with: the one before `from`, or `first` when there is none before. */
  base: Day,
  /** The last day that can be chosen. */
  today: Day,
  /** True when the question started before `first`. */
  clipped: z.boolean(),
});

/**
 * The prices do not always arrive on time, and a change with a date of the past makes the server compute its days again.
 * The page shows what it has and says what is missing.
 */
export const Freshness = {
  /** The day of the prices in use, the oldest one when the games have different days. Null without any price. */
  pricesDay: Day.nullable(),
  waitingFrom: WaitingFrom,
};

// ---------- what happened in the period ----------

/** What was owned on an evening. */
const Evening = z.strictObject({ copies: Count, value: Total });

/** The first number of the analytics, and the sum that explains how it got there. It also says if there is something to show at all. */
export const headline = reading({
  name: "analytics.headline",
  live: true,
  input: Question,
  output: z.strictObject({
    period: PeriodShown,
    /** On the evening of `to`. When that is today, it is the binder of now. */
    copies: Count,
    cards: Count,
    value: Total,
    /** On the evening of `base`. Null when the history has one evening only, and then `change` is null too. */
    start: Evening.nullable(),
    change: z
      .strictObject({
        amount: Amount,
        growth: Growth,
        /** What the copies gained or lost while they were owned. `fromPrices` and `fromCards` together are always `amount`, to the cent. */
        fromPrices: Amount,
        /** The copies that came in, less the ones that left, each at the price of its day. */
        fromCards: Amount,
      })
      .nullable(),
    added: Count,
    removed: Count,
    /** The binder of now, for a period that ends before today. */
    now: Evening,
    copiesOfOtherGames: Count,
    /** False when no card of the page has ever had a price. Then the blocks with prices are not on the page. */
    hasPrices: z.boolean(),
    ...Freshness,
  }),
});

/**
 * A point of the chart. A game that is not in the question, or that has copies but no price at all on that evening, is null.
 * The total is null when there were copies and none had a price, and when there is no rate for that day. It is zero only without copies, as in `Total`.
 */
export const ValuePoint = z.strictObject({
  day: Day,
  total: Amount.nullable(),
  yugioh: Amount.nullable(),
  pokemon: Amount.nullable(),
  magic: Amount.nullable(),
  /**
   * True when the file of a game that the person had on that evening never arrived. The value uses the prices of the days before, and the chart marks it.
   * Never true for today: `pricesDay` says which prices are in use.
   */
  oldPrices: z.boolean(),
});

/** The value of each evening, in total and by game. One point for each day, or for each week when the period is longer than 400 days. */
export const value = reading({
  name: "analytics.value",
  live: true,
  input: Question,
  output: z.strictObject({
    points: z.array(ValuePoint).max(800),
    /** The games of the copies in the period: the ones with a price, that have a line, and the ones without, that the screen names. */
    games: z.array(Game).max(Game.options.length),
    gamesWithoutPrices: z.array(Game).max(Game.options.length),
  }),
});

/** The copies that came in, for each day, week or month. */
export const added = reading({
  name: "analytics.added",
  live: true,
  input: Question,
  output: z.strictObject({
    /** Days up to 31 columns, then weeks from Monday up to 31 columns, then months. */
    unit: z.enum(["day", "week", "month"]),
    /** The columns without copies are there too. The first and the last can be shorter than a week or a month. */
    columns: z.array(z.strictObject({ from: Day, to: Day, total: Count, yugioh: Count, pokemon: Count, magic: Count })).max(400),
    /** The games that this person has, or had. */
    games: z.array(Game).max(Game.options.length),
  }),
});

/** Copies for each kind of movement, and what the purchases cost. */
export const kinds = reading({
  name: "analytics.kinds",
  live: true,
  input: Question,
  output: z.strictObject({
    /** Only the kinds with a movement, always in the same order. */
    kinds: z.array(z.strictObject({ kind: MovementKind, added: Count, removed: Count })).max(MovementKind.options.length),
    /** For all the purchases of the period, also of copies that went away later. Null when no amount is known. */
    paid: Amount.nullable(),
    /** Copies bought without an amount, or in a currency without a rate for that day. They are not in `paid`. */
    withoutAmount: Count,
  }),
});

const Mover = z.strictObject({
  printing: PrintingBrief,
  version: Version,
  /** Of the copies owned, for the picture. */
  lang: CardLanguage,
  /** Of one copy, on the two evenings. */
  before: Amount,
  after: Amount,
  change: Amount,
  ratio: Ratio,
  /** Some prices between the two evenings, for the small line. Only to draw. */
  line: z.array(Amount).max(61),
});
const Movers = z.strictObject({ up: z.array(Mover).max(5), down: z.array(Mover).max(5) });

/** The versions owned at the end of the period, and that the person already had when it started, whose price moved most, five up and five down, counted in money and in percent. */
export const movers = reading({
  name: "analytics.movers",
  live: true,
  input: Question,
  output: z.strictObject({
    byAmount: Movers,
    byRatio: Movers,
    /** One euro in the currency of the person. A card under it on one of the two evenings is left out, because a few cents would be a large percentage. Null when there is no rate. */
    minimum: Amount.nullable(),
  }),
});

// ---------- what is owned at the end of the period ----------

const Spent = z.strictObject({
  /** Copies with a recorded price and with a price now. Only these are in the three amounts. */
  copies: Count,
  paid: Amount,
  worth: Amount,
  difference: Amount,
  /** Of what was paid, also when it is very large. Null when nothing was paid. */
  growth: Ratio.nullable(),
  /** Copies without a recorded price: packs, trades, gifts, purchases without an amount. */
  notRecorded: Count,
  /** Copies with a recorded price but without a price now, and what they had cost. */
  noPrice: Count,
  noPricePaid: Amount,
});

/**
 * What was paid for the copies still owned at the end of the period, against what they are worth. When copies of a kind have gone away,
 * the app counts the ones without a recorded price as the first to go, and the others at the average that was paid until then.
 */
export const spent = reading({
  name: "analytics.spent",
  live: true,
  input: Question,
  output: z.strictObject({
    all: Spent,
    games: z.array(Spent.extend({ game: Game })).max(Game.options.length),
    /** The largest difference first. */
    sets: z.array(Spent.extend({ set: SetBrief })).max(200),
    /** The expansions after the first 200, together. */
    otherSets: Spent.extend({ sets: z.int().min(1) }).nullable(),
  }),
});

/** The largest groups by copies and by value. The rest is one row, but never for a single group: it would take the place of its name. */
const ranking = <What extends z.ZodType>(what: What) =>
  z.strictObject({
    byCopies: z.strictObject({
      groups: z.array(z.strictObject({ what, copies: z.int().min(1), share: Share })).max(9),
      rest: z.strictObject({ groups: z.int().min(2), copies: z.int().min(2), share: Share }).nullable(),
    }),
    /** Groups without any price are not here. */
    byValue: z.strictObject({
      groups: z.array(z.strictObject({ what, value: Amount, share: Share })).max(9),
      rest: z.strictObject({ groups: z.int().min(2), value: Amount, share: Share }).nullable(),
    }),
  });

/** How the binder is divided, in the five ways of the page. They come together, so changing way does not wait. */
export const mix = reading({
  name: "analytics.mix",
  live: true,
  input: Question,
  output: z.strictObject({
    /** Null when one game is chosen, because there is nothing to divide. */
    game: ranking(Game).nullable(),
    set: ranking(SetBrief),
    /** With the game, because "Ultra Rare" is not the same thing in two games. The name is null when the source has none. */
    rarity: ranking(z.strictObject({ game: Game, name: z.string().nullable() })),
    lang: ranking(CardLanguage),
    /** From the best to the worst, not by size. */
    condition: ranking(Condition),
    /** Copies without a price, left out of the values. */
    unpriced: Count,
  }),
});

/** The ten cards that hold most of the value. All the versions and languages of a card count together. */
export const top = reading({
  name: "analytics.top",
  live: true,
  input: Question,
  output: z.strictObject({
    items: z
      .array(
        z.strictObject({
          printing: PrintingBrief,
          /** Of the copies worth most, for the picture. */
          lang: CardLanguage,
          copies: z.int().min(1),
          value: Amount,
          share: Share,
        }),
      )
      .max(10),
    /** The part of the whole value that is in `items`. */
    share: Share,
    /** All the cards with a price. */
    cards: Count,
  }),
});
