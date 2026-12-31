import type * as cardPage from "../../../src/contracts/card-page.ts";
import type { Examples } from "./example.ts";
import { blueBinder, box, dragon, favourites, firstEdition, inLegend, legend, unlimited } from "./things.ts";

export const examples: Examples<typeof cardPage> = {
  head: {
    input: { printingId: "40211" },
    output: {
      printing: dragon,
      otherName: { text: "Blue-Eyes White Dragon", lang: "en" },
      pictures: ["it", "en"],
      artist: null,
      facts: { game: "yugioh", type: "Normal Monster", race: "Dragon", attribute: "LIGHT", level: { kind: "level", value: 8 }, attack: "3000", defence: "2500" },
      versions: [
        { ...unlimited, copies: 3, alert: "waiting" },
        { ...firstEdition, copies: 0, alert: null },
      ],
      firstVersion: "71403",
      wishes: 2,
    },
  },
  prices: {
    input: { printingId: "40211", days: 7 },
    output: {
      versions: [
        {
          variantId: "71403",
          price: "29.30",
          history: {
            points: [
              { day: "2026-12-22", price: "28.00" },
              { day: "2026-12-23", price: "28.90" },
              { day: "2026-12-24", price: "29.30" },
            ],
            low: "28.00",
            high: "29.30",
            change: 0.0464,
            startsWith: "firstPrice",
          },
        },
        { variantId: "71402", price: null, history: null },
      ],
    },
  },
  copies: {
    input: { printingId: "40211" },
    output: {
      copies: 3,
      free: 1,
      value: { value: "87.90", priced: 3, unpriced: 0 },
      holdings: [
        {
          holdingId: "5120",
          version: unlimited,
          lang: "it",
          condition: "EX",
          copies: 3,
          free: 1,
          value: "87.90",
          averagePaid: "23.53",
          place: { ...box, note: "second row" },
          collections: [{ ...favourites, copies: 2, place: blueBinder }],
          photos: [{ photoId: "77", addedAt: "2026-12-20T17:41:09.120Z" }],
        },
      ],
      past: [{ holdingId: "4870", version: firstEdition, lang: "en", condition: "NM", photos: [{ photoId: "52", addedAt: "2026-11-02T10:15:00.000Z" }] }],
      takenBy: [favourites, inLegend],
      hasCollections: true,
    },
  },
  movements: {
    input: { printingId: "40211" },
    output: {
      items: [
        {
          movementId: "60412",
          day: "2026-12-20",
          kind: "purchase",
          change: 2,
          copy: { holdingId: "5120", variantId: "71403", version: unlimited, lang: "it", condition: "EX" },
          note: "market in Lucca",
          price: { typed: { amount: "20.00", currency: "EUR" }, amount: "23.53", total: "47.06" },
        },
      ],
      page: 1,
      pages: 1,
      total: 1,
    },
  },
  otherPrintings: {
    input: { printingId: "40211" },
    output: {
      items: [
        {
          printing: {
            ...dragon,
            printingId: "40877",
            set: { ...legend, setId: "318", code: "SDK", name: { text: "Starter Deck: Kaiba", lang: "en" }, releasedOn: "2002-03-29" },
            number: "SDK-001",
            code: "SDK-I001",
          },
          price: "11.80",
          copies: 0,
        },
      ],
      page: 1,
      pages: 1,
      total: 1,
    },
  },
};
