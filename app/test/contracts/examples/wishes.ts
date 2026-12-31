import type { z } from "zod";
import type * as wishes from "../../../src/contracts/wishes.ts";
import type { Examples } from "./example.ts";
import { dragon, firstEdition, unlimited } from "./things.ts";

/** Any version, in Italian, not over 20 euro. The person sees the amounts in dollars. */
const wish: z.input<typeof wishes.Wish> = {
  wishId: "881",
  printing: dragon,
  copy: 1,
  copies: 2,
  variantId: null,
  shown: { variantId: "71403", version: unlimited, price: "29.30" },
  lang: "it",
  condition: null,
  limit: { typed: { amount: "20.00", currency: "EUR" }, amount: "23.53" },
  within: false,
  over: 0.245,
  kind: "trade",
  paid: null,
  collection: { collectionId: "9", name: "Blue-Eyes", hue: 215 },
  note: "Marco has two",
  owned: 1,
};
const threshold = { typed: { amount: "300.00", currency: "EUR" }, amount: "353.00" } as const;

export const examples: Examples<typeof wishes> = {
  counts: {
    input: { game: "yugioh" },
    output: { wishes: { here: 14, everywhere: 31 }, alerts: { here: 0, everywhere: 3 } },
  },
  list: { input: { game: null, order: "limit" }, output: { items: [wish], page: 1, pages: 1, total: 1 } },
  totals: {
    input: { game: null },
    output: { all: { value: "412.70", priced: 28, unpriced: 3 }, within: { value: "36.15", priced: 5, unpriced: 0 } },
  },
  one: { input: { wishId: "881" }, output: { wish } },
  add: {
    input: { printingId: "40211", copies: 2, lang: "it", limit: { amount: "20.00", currency: "EUR" }, kind: "trade", collectionId: "9" },
    output: { wishIds: ["881", "882"] },
    refusals: { cardNotAccepted: { collectionId: "9", name: "Blue-Eyes", limit: "customSet" } },
  },
  change: {
    input: { wishId: "881", limit: { amount: "25.00", currency: "EUR" } },
    output: {},
    refusals: { cardNotAccepted: { collectionId: "12", name: "Master set 151", limit: "set" } },
  },
  oneMore: { input: { wishId: "881" }, output: { wishId: "883" } },
  remove: { input: { wishIds: ["881", "882"] }, output: { removed: 2 } },
  alerts: {
    input: { game: null },
    output: {
      items: [
        {
          alertId: "57",
          printing: dragon,
          version: firstEdition,
          direction: "below",
          threshold,
          state: "reached",
          reached: { on: "2026-12-24", price: { amount: "289.00", currency: "EUR" } },
          price: "340.06",
          past: true,
          gap: 0.0367,
        },
      ],
      page: 1,
      pages: 1,
      total: 1,
    },
  },
  alertForm: {
    input: { printingId: "40211" },
    output: {
      printing: dragon,
      versions: [
        { ...firstEdition, price: "340.06", alert: { alertId: "57", direction: "below", threshold, state: "reached" } },
        { ...unlimited, price: "29.30", alert: null },
      ],
    },
  },
  createAlert: {
    input: { variantId: "71402", direction: "below", threshold: { amount: "300.00", currency: "EUR" } },
    output: { alertId: "57" },
    refusals: { alertExists: { alertId: "41" } },
  },
  changeAlert: {
    input: { alertId: "57", threshold: { amount: "280.00", currency: "EUR" } },
    output: {},
  },
  removeAlert: { input: { alertId: "57" }, output: {} },
};
