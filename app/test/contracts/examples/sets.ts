import type { z } from "zod";
import type * as sets from "../../../src/contracts/sets.ts";
import type { Examples } from "./example.ts";
import { dragon, firstEdition, legend, pokemon151, unlimited } from "./things.ts";

const progress = { have: 58, places: 126, unknown: 0 };

/** Announced: the source says how many codes it has, but lists no card yet. */
const phoenix: z.input<typeof sets.SetRow> = {
  setId: "1961",
  game: "yugioh",
  code: "IMPH",
  name: { text: "Immortal Phoenix", lang: "en" },
  releasedOn: "2027-01-28",
  symbol: false,
  logo: false,
  series: null,
  progress: { have: 0, places: 100, unknown: 100 },
  reminder: true,
};

export const examples: Examples<typeof sets> = {
  counts: { input: { game: null }, output: { released: 1956, coming: 15 } },
  list: {
    input: { game: "yugioh", part: "coming" },
    output: { items: [phoenix], page: 1, pages: 1, total: 1 },
  },
  progress: {
    input: { game: "yugioh" },
    output: {
      items: [{ ...legend, progress, value: { value: "312.40", priced: 71, unpriced: 3 } }],
      page: 1,
      pages: 1,
      total: 1,
      unpriced: 3,
    },
  },
  one: {
    input: { setId: "1217" },
    output: {
      ...pokemon151, logo: true, series: "Scarlatto e Violetto", progress: { have: 164, places: 207, unknown: 0 }, reminder: false,
      otherName: null, type: null, printedTotal: 165, codes: null, collections: [{ collectionId: "12", name: "Master set 151", hue: 200 }],
    },
  },
  completion: {
    input: { setId: "311" },
    output: {
      progress,
      value: { value: "312.40", priced: 71, unpriced: 3 },
      cost: { value: "42.10", priced: 66, unpriced: 2 },
      severalRarities: false,
    },
  },
  checklist: {
    input: { setId: "311", countBy: "version", show: "missing" },
    output: {
      items: [
        { printing: dragon, version: firstEdition, rarityTells: false, copies: 0, value: null, lowest: "289.00", otherVersion: true, wishIds: ["881", "882"] },
      ],
      page: 1,
      pages: 1,
      total: 1,
      counts: { all: 252, owned: 251, missing: 1, toWish: 0 },
    },
  },
  missing: {
    input: { setId: "311" },
    output: { cards: [{ number: "LOB-001", name: dragon.name, rarity: "Ultra Rare", version: unlimited, lowest: "24.90" }] },
  },
  wishMissing: { input: { setId: "311" }, output: { added: 66 } },
  remind: { input: { setId: "1961", on: true }, output: {} },
};
