import type { z } from "zod";
import type * as analytics from "../../../src/contracts/analytics.ts";
import type { Examples } from "./example.ts";
import { charizard, finalFantasy, foil, holo, pokemon151, sephiroth } from "./things.ts";

const question = { game: null, period: { days: 90 } } as const;
const spent = { copies: 210, paid: "1840.00", worth: "2415.50", difference: "575.50", growth: 0.3128, notRecorded: 96, noPrice: 31, noPricePaid: "402.00" };
const mover: z.input<typeof analytics.movers.output>["byAmount"]["up"][number] = {
  printing: charizard, version: holo, lang: "it", before: "241.00", after: "289.50", change: "48.50", ratio: 0.2012, line: ["241.00", "250.10", "262.75", "289.50"],
};
const fall: typeof mover = {
  printing: sephiroth, version: foil, lang: "en", before: "61.20", after: "44.90", change: "-16.30", ratio: -0.2663, line: ["61.20", "52.00", "44.90"],
};

export const examples: Examples<typeof analytics> = {
  headline: {
    input: question,
    output: {
      period: { first: "2026-12-10", from: "2026-12-10", to: "2026-12-24", base: "2026-12-10", today: "2026-12-24", clipped: true },
      copies: 337, cards: 251, value: { value: "2933.15", priced: 306, unpriced: 31 },
      start: { copies: 316, value: { value: "2843.02", priced: 287, unpriced: 29 } },
      change: { amount: "90.13", growth: 0.0317, fromPrices: "31.08", fromCards: "59.05" },
      added: 24, removed: 3,
      now: { copies: 337, value: { value: "2933.15", priced: 306, unpriced: 31 } },
      copiesOfOtherGames: 0, hasPrices: true, pricesDay: "2026-12-24", waitingFrom: "2026-12-18",
    },
  },
  value: {
    input: question,
    output: {
      points: [
        { day: "2026-12-10", total: "2843.02", yugioh: null, pokemon: "1950.10", magic: "892.92", oldPrices: false },
        { day: "2026-12-11", total: "2843.02", yugioh: null, pokemon: "1950.10", magic: "892.92", oldPrices: true },
        { day: "2026-12-24", total: "2933.15", yugioh: null, pokemon: "2010.40", magic: "922.75", oldPrices: false },
      ],
      games: ["pokemon", "magic"], gamesWithoutPrices: ["yugioh"],
    },
  },
  added: {
    input: question,
    output: {
      unit: "day",
      columns: [
        { from: "2026-12-11", to: "2026-12-11", total: 0, yugioh: 0, pokemon: 0, magic: 0 },
        { from: "2026-12-12", to: "2026-12-12", total: 24, yugioh: 2, pokemon: 20, magic: 2 },
      ],
      games: ["yugioh", "pokemon", "magic"],
    },
  },
  kinds: {
    input: question,
    output: {
      kinds: [
        { kind: "purchase", added: 9, removed: 0 },
        { kind: "pack", added: 15, removed: 0 },
        { kind: "trade", added: 0, removed: 3 },
      ],
      paid: "212.40", withoutAmount: 1,
    },
  },
  movers: { input: question, output: { byAmount: { up: [mover], down: [fall] }, byRatio: { up: [mover], down: [fall] }, minimum: "1.00" } },
  spent: {
    input: question,
    output: {
      all: spent,
      games: [
        { game: "yugioh", copies: 0, paid: "0.00", worth: "0.00", difference: "0.00", growth: null, notRecorded: 0, noPrice: 31, noPricePaid: "402.00" },
        { game: "pokemon", copies: 210, paid: "1840.00", worth: "2415.50", difference: "575.50", growth: 0.3128, notRecorded: 96, noPrice: 0, noPricePaid: "0.00" },
      ],
      sets: [{ ...spent, set: pokemon151 }],
      otherSets: null,
    },
  },
  mix: {
    input: question,
    output: {
      game: {
        byCopies: { groups: [{ what: "pokemon", copies: 201, share: 0.5964 }, { what: "magic", copies: 105, share: 0.3116 }, { what: "yugioh", copies: 31, share: 0.092 }], rest: null },
        byValue: { groups: [{ what: "pokemon", value: "2010.40", share: 0.6854 }, { what: "magic", value: "922.75", share: 0.3146 }], rest: null },
      },
      set: {
        byCopies: { groups: [{ what: pokemon151, copies: 122, share: 0.362 }, { what: finalFantasy, copies: 88, share: 0.2611 }], rest: { groups: 14, copies: 127, share: 0.3769 } },
        byValue: { groups: [{ what: pokemon151, value: "1320.80", share: 0.4503 }], rest: { groups: 11, value: "1612.35", share: 0.5497 } },
      },
      rarity: {
        byCopies: { groups: [{ what: { game: "pokemon", name: "Common" }, copies: 118, share: 0.3501 }], rest: { groups: 12, copies: 219, share: 0.6499 } },
        byValue: { groups: [{ what: { game: "pokemon", name: "Special Illustration Rare" }, value: "1104.00", share: 0.3764 }], rest: { groups: 10, value: "1829.15", share: 0.6236 } },
      },
      lang: { byCopies: { groups: [{ what: "it", copies: 337, share: 1 }], rest: null }, byValue: { groups: [{ what: "it", value: "2933.15", share: 1 }], rest: null } },
      condition: {
        byCopies: { groups: [{ what: "MT", copies: 12, share: 0.0356 }, { what: "NM", copies: 325, share: 0.9644 }], rest: null },
        byValue: { groups: [{ what: "MT", value: "433.15", share: 0.1477 }, { what: "NM", value: "2500.00", share: 0.8523 }], rest: null },
      },
      unpriced: 31,
    },
  },
  top: {
    input: question,
    output: { items: [{ printing: charizard, lang: "it", copies: 1, value: "289.50", share: 0.0987 }, { printing: sephiroth, lang: "en", copies: 2, value: "89.80", share: 0.0306 }], share: 0.1293, cards: 221 },
  },
};
