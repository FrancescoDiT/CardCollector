import type * as health from "../../../src/contracts/health.ts";
import type { Examples } from "./example.ts";

export const examples: Examples<typeof health> = {
  check: { input: {}, output: null },
  sources: {
    input: {},
    output: {
      sources: [
        { source: "cardmarket", state: "ok", lastGood: "2026-12-24T05:31:12.000Z" },
        { source: "scryfall", state: "ok", lastGood: "2026-12-24T05:30:58.000Z" },
        { source: "tcgdex", state: "problem", lastGood: "2026-12-23T05:30:41.000Z" },
        { source: "ygoprodeck", state: "ok", lastGood: "2026-12-24T05:30:09.000Z" },
      ],
      pricesSince: "2026-12-10",
    },
  },
  problems: {
    input: {},
    output: {
      problems: [
        { part: "catalogue", game: "pokemon", lastGood: "2026-12-20T05:30:41.000Z" },
        { part: "restoreTest", game: null, lastGood: null },
      ],
    },
  },
};
