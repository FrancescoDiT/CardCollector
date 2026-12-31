import type { z } from "zod";
import type * as copies from "../../../src/contracts/copies.ts";
import type { Examples } from "./example.ts";
import { charizard, dragon, favourites, firstEdition, inLegend, unlimited } from "./things.ts";

const oldDragon: z.input<typeof copies.Copy> = { holdingId: "5120", printing: dragon, variantId: "71403", version: unlimited, lang: "it", condition: "EX" };
/** One version only, so there is nothing to tell apart. */
const shiny: z.input<typeof copies.Copy> = { holdingId: "5388", printing: charizard, variantId: "190233", version: null, lang: "en", condition: "NM" };

/** The person sees dollars, and paid in euro. */
const bought: z.input<typeof copies.Movement> = {
  movementId: "60412",
  day: "2026-12-20",
  kind: "purchase",
  change: 2,
  copy: oldDragon,
  note: "market in Lucca",
  price: { typed: { amount: "20.00", currency: "EUR" }, amount: "23.53", total: "47.06" },
};
const traded: z.input<typeof copies.Movement> = { movementId: "60398", day: "2026-12-18", kind: "trade", change: -1, copy: shiny, note: null, price: null };

const card = {
  printing: dragon,
  otherName: { text: "Blue-Eyes White Dragon", lang: "en" as const },
  pictures: ["it" as const, "en" as const],
  owned: 3,
  versions: [
    { ...unlimited, price: "29.30" },
    { ...firstEdition, price: null },
  ],
  collections: [favourites, inLegend],
};
const refusals = {
  cardNotAccepted: { collectionId: "7", name: "La prima", limit: "set" as const },
  notEnoughFree: { free: 1, owned: 3, collections: [{ collectionId: "3", name: "Preferite", copies: 2 }] },
  notEnoughOnDay: { day: "2026-11-02", available: 0 },
  copiesAssigned: { copies: 1, collections: [{ collectionId: "3", name: "Preferite", copies: 2 }] },
  leftLater: { day: "2026-12-18" },
};

export const examples: Examples<typeof copies> = {
  form: { input: { printingId: "40211" }, output: { ...card, start: { lang: "it", condition: "NM" } } },
  wishForm: {
    input: { wishId: "881" },
    output: {
      ...card,
      start: { variantId: "71403", lang: "it", condition: "NM", kind: "purchase", price: { amount: "18.50", currency: "EUR" }, collectionId: "3", note: "Marco has two" },
      limit: "23.53",
    },
  },
  dayPrices: {
    input: { printingId: "40211", day: "2026-11-02" },
    output: {
      prices: [
        { variantId: "71403", price: "27.10", day: "2026-11-01" },
        { variantId: "71402", price: null, day: null },
      ],
    },
  },
  add: {
    input: {
      variantId: "71403",
      lang: "it",
      condition: "EX",
      quantity: 2,
      kind: "purchase",
      day: "2026-12-20",
      price: { amount: "20.00", currency: "EUR" },
      note: "market in Lucca",
      collectionId: "3",
    },
    output: { movementId: "60412", holdingId: "5120", waitingFrom: "2026-12-20" },
    refusals: { cardNotAccepted: refusals.cardNotAccepted },
  },
  justAdded: {
    input: { since: "5f0c7a52-6a3e-4a55-9d0f-0b9f2f4b8f11" },
    output: {
      items: [
        {
          changeId: "b1c1a4f0-2f0b-4a83-8a53-6d6c62a4b0de",
          copy: oldDragon,
          copies: 2,
          day: "2026-12-20",
          price: "29.30",
          collection: favourites,
        },
        { changeId: "5f0c7a52-6a3e-4a55-9d0f-0b9f2f4b8f11", copy: shiny, copies: 1, day: "2026-12-24", price: null, collection: null },
      ],
      copies: 3,
      value: { value: "58.60", priced: 2, unpriced: 1 },
      waitingFrom: "2026-12-20",
    },
  },
  available: { input: { holdingId: "5120", day: "2026-12-21" }, output: { free: 1, available: 1 } },
  remove: {
    input: { holdingId: "5388", quantity: 1, kind: "trade", day: "2026-12-18" },
    output: { movementId: "60398", waitingFrom: "2026-12-18" },
    refusals: { notEnoughFree: refusals.notEnoughFree, notEnoughOnDay: refusals.notEnoughOnDay },
  },
  history: {
    input: { game: null, search: "", kind: null, days: 30 },
    output: {
      items: [
        { type: "movement", ...bought },
        { type: "movement", ...traded },
        {
          type: "import",
          importId: "14",
          fileName: "binder.csv",
          importedAt: "2026-12-10T18:04:11.402Z",
          rows: 380,
          allRows: 512,
          copies: 455,
          firstDay: "2026-11-30",
          lastDay: "2026-12-10",
        },
      ],
      page: 1,
      pages: 1,
      total: 3,
      days: [
        { day: "2026-12-20", copiesIn: 2, copiesOut: 0 },
        { day: "2026-12-18", copiesIn: 0, copiesOut: 1 },
        { day: "2026-12-10", copiesIn: 60, copiesOut: 0 },
      ],
      rows: 382,
      copiesIn: 457,
      copiesOut: 1,
      neverUsed: false,
      waitingFrom: null,
    },
  },
  importRows: { input: { importId: "14", days: 30 }, output: { items: [bought], page: 1, pages: 1, total: 1 } },
  cancelMovement: {
    input: { movementId: "60412" },
    output: { waitingFrom: "2026-12-20" },
    refusals: { copiesAssigned: refusals.copiesAssigned, leftLater: refusals.leftLater },
  },
  cancelImport: {
    input: { importId: "14" },
    output: { copies: 620, waitingFrom: "2026-10-04" },
    refusals: {
      importInUse: {
        cards: [
          { printingId: "40211", name: dragon.name, code: "LDD-I001", lang: "it", condition: "EX", reason: "assigned", copies: 2 },
          { printingId: "98604", name: charizard.name, code: "MEW 199/165", lang: "en", condition: "NM", reason: "leftLater", copies: 1 },
        ],
        total: 2,
      },
    },
  },
};
