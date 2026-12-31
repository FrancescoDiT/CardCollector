import type * as overview from "../../../src/contracts/overview.ts";
import type { Examples } from "./example.ts";
import { charizard, finalFantasy, firstEdition, foil, holo, magician, pokemon151, sephiroth } from "./things.ts";

const scope = { game: null };

export const examples: Examples<typeof overview> = {
  binder: { input: scope, output: { copies: 337, cards: 251, copiesOfOtherGames: 0 } },
  value: {
    input: { game: null, days: 30 },
    output: {
      value: { value: "2933.15", priced: 306, unpriced: 31 }, copies: 337, cards: 251, free: 190, inCollections: 147, added: 24,
      base: "2026-12-10", clipped: true, growth: 0.0317,
      points: [{ day: "2026-12-10", value: "2843.02" }, { day: "2026-12-11", value: "2851.77" }, { day: "2026-12-24", value: "2933.15" }],
      pricesDay: "2026-12-24", waitingFrom: null,
    },
  },
  games: {
    input: {},
    output: {
      games: [
        { game: "yugioh", copies: 31, value: { value: "0.00", priced: 0, unpriced: 31 }, line: [], top: { printing: magician, lang: "it" } },
        { game: "pokemon", copies: 201, value: { value: "2010.40", priced: 201, unpriced: 0 }, line: ["1950.10", "1985.33", "2010.40"], top: { printing: charizard, lang: "it" } },
        { game: "magic", copies: 105, value: { value: "922.75", priced: 105, unpriced: 0 }, line: ["892.92", "866.44", "922.75"], top: { printing: sephiroth, lang: "en" } },
      ],
    },
  },
  topCards: {
    input: scope,
    output: {
      items: [
        { holdingId: "5120", printing: charizard, lang: "it", price: "289.50" },
        { holdingId: "5177", printing: sephiroth, lang: "en", price: "44.90" },
        { holdingId: "5004", printing: magician, lang: "it", price: null },
      ],
    },
  },
  lookAt: {
    input: scope,
    output: {
      alerts: [
        {
          key: { kind: "alert", alertId: "14", day: "2026-12-24" }, unread: true, printing: charizard, variantId: "190233", version: holo,
          price: { amount: "289.50", currency: "EUR" }, limit: { amount: "280.00", currency: "EUR" }, direction: "above",
        },
      ],
      wishes: [
        {
          key: { kind: "wish", printingId: "31877", day: "2026-12-22" }, unread: false, printing: sephiroth, variantId: "60412", version: null,
          price: { amount: "44.90", currency: "EUR" }, limit: { amount: "45.00", currency: "EUR" }, wishes: 2,
        },
      ],
    },
  },
  lastAdded: {
    input: scope,
    output: {
      items: [
        { holdingId: "5177", printing: sephiroth, version: foil, lang: "en", condition: "NM", copies: 2, free: 1, price: "44.90", value: "89.80" },
        { holdingId: "5004", printing: magician, version: firstEdition, lang: "it", condition: "EX", copies: 1, free: 0, price: null, value: null },
      ],
    },
  },
  collections: {
    input: scope,
    output: { items: [{ collectionId: "7", name: "Kanto", hue: 28, copies: 122, value: { value: "1320.80", priced: 122, unpriced: 0 } }], others: 0 },
  },
  releases: {
    input: scope,
    output: {
      out: [{ ...finalFantasy, cards: 599 }, { ...pokemon151, cards: 207 }],
      coming: [{ setId: "951", game: "pokemon", code: null, name: { text: "Dominio Delta", lang: "it" }, releasedOn: "2027-02-12", symbol: false, cards: null }],
    },
  },
  completion: { input: { game: "pokemon" }, output: { items: [{ ...pokemon151, progress: { have: 122, places: 207, unknown: 0 } }], sets: 1 } },
  rarities: { input: { game: "pokemon" }, output: { items: [{ name: "Common", copies: 118 }, { name: "Special Illustration Rare", copies: 6 }, { name: null, copies: 2 }] } },
};
