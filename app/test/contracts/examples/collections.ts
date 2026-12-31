import type * as collections from "../../../src/contracts/collections.ts";
import type { Examples } from "./example.ts";
import {
  blueBinder, charizard, dragon, dragons, favourites as brief, firstEdition, holo, inLegend as other, legend, magician, pokemon151,
} from "./things.ts";

const inLegend = { ...other, takes: { kind: "set" as const, set: legend } };
const favourites = { ...brief, takes: { kind: "all" as const } };

const refusals = {
  cardsDoNotFit: {
    copies: 1,
    collections: [
      {
        collectionId: "3",
        name: "Preferite",
        copies: 1,
        rows: [{ holdingId: "5102", printing: charizard, version: holo, lang: "it" as const, condition: "NM" as const, rarityTells: false, copies: 1 }],
      },
    ],
  },
};

export const examples: Examples<typeof collections> = {
  list: {
    input: { game: "yugioh" },
    output: {
      collections: [
        { ...favourites, copies: 12, value: { value: "0.00", priced: 0, unpriced: 12 }, top: [dragon], progress: null },
        { ...inLegend, copies: 31, value: { value: "418.20", priced: 30, unpriced: 1 }, top: [dragon, magician], progress: { have: 29, places: 126, unknown: 0 } },
      ],
      all: 3,
    },
  },
  pool: {
    input: {},
    output: {
      games: [
        { game: "yugioh", owned: 4210, assigned: 640 },
        { game: "pokemon", owned: 1808, assigned: 233 },
        { game: "magic", owned: 0, assigned: 0 },
      ],
      inside: { value: "2310.75", priced: 861, unpriced: 12 },
    },
  },
  names: { input: {}, output: { collections: [inLegend, favourites] } },
  one: {
    input: { collectionId: "7", game: "yugioh" },
    output: {
      ...inLegend,
      description: "Le carte del 2002, in italiano dove si può",
      createdAt: "2026-12-23T17:41:08.120Z",
      place: blueBinder,
      fits: true,
      copies: 31,
      cards: 29,
      value: { value: "418.20", priced: 30, unpriced: 1 },
      free: 14,
      games: [
        { game: "yugioh", copies: 31 },
        { game: "pokemon", copies: 0 },
        { game: "magic", copies: 0 },
      ],
      goal: { progress: { have: 29, places: 126, unknown: 0 }, whole: { have: 29, places: 126, unknown: 0 }, fillable: 9, elsewhere: 2 },
    },
  },
  // A collection that completes a custom set with cards of two games, with one game chosen
  binder: {
    input: { collectionId: "9", game: "yugioh", pages: 1 },
    output: {
      order: "number",
      missing: true,
      pages: 1,
      sheets: [
        {
          page: 1,
          pockets: [
            { kind: "card", version: firstEdition, printing: dragon, lang: "it", copies: 2, price: "120.50", holdingId: null, tells: ["version"] },
            { kind: "missing", printing: magician, rarityTells: false, free: "812", elsewhere: null },
            { kind: "hidden", game: "pokemon" },
            { kind: "empty" },
            { kind: "empty" },
            { kind: "empty" },
            { kind: "empty" },
            { kind: "empty" },
            { kind: "empty" },
          ],
        },
      ],
      total: 2,
      found: null,
      movable: false,
      arranged: false,
      grey: true,
    },
  },
  copies: {
    input: { collectionId: "7", search: "occhi blu", find: ["4410"] },
    output: {
      items: [
        {
          kind: "copies",
          holdingId: "4410",
          version: firstEdition,
          printing: dragon,
          lang: "it",
          condition: "EX",
          rarityTells: false,
          copies: 2,
          free: 1,
          price: "120.50",
          value: "241.00",
        },
        { kind: "missing", printing: magician, rarityTells: false, free: null, elsewhere: "Preferite", lowest: "38.00" },
      ],
      page: 1,
      pages: 1,
      total: 2,
      order: "number",
      missing: true,
      found: 0,
    },
  },
  kinds: {
    input: { collectionId: "7", variantId: "71402" },
    output: {
      rarityTells: false,
      kinds: [
        { holdingId: "4409", lang: "en", condition: "NM", copies: 0, free: 1 },
        { holdingId: "4410", lang: "it", condition: "EX", copies: 2, free: 1 },
      ],
    },
  },
  offer: {
    input: { collectionId: "7", search: "mago" },
    output: {
      items: [
        {
          holdingId: "812",
          version: { ...firstEdition, variantId: "71440" },
          printing: magician,
          lang: "it",
          condition: "NM",
          rarityTells: false,
          price: null,
          free: 1,
          place: "Scatola 1",
          note: "seconda fila",
        },
      ],
      page: 1,
      pages: 1,
      total: 1,
      order: "number",
      free: 14,
      owned: true,
    },
  },
  preview: {
    input: { collectionId: "3", completes: { kind: "set", setId: "311" } },
    output: { copies: 12, leaving: 1, top: [dragon] },
  },
  takingCard: { input: { printingId: "98604" }, output: { collections: [favourites], all: 3 } },
  takingCopies: {
    input: { holdingIds: ["812", "5102"] },
    output: {
      collections: [
        { ...inLegend, takesCards: 1, oneOfEach: 1, everyFree: 1 },
        { ...favourites, takesCards: 2, oneOfEach: 2, everyFree: 4 },
      ],
    },
  },
  setsToComplete: {
    input: { game: "pokemon", search: "mew" },
    output: {
      customSets: [{ ...dragons, cards: 60 }],
      expansions: [{ game: "pokemon", sets: { items: [{ ...pokemon151, places: 207 }], page: 1, pages: 1, total: 1 } }],
    },
  },
  create: {
    input: { name: "La prima", description: "", hue: 45, takes: { kind: "set", setId: "311" } },
    output: { collectionId: "7" },
  },
  update: {
    input: { collectionId: "3", completes: { kind: "set", setId: "311" }, leaving: 1 },
    output: { copies: 1 },
    refusals,
  },
  remove: { input: { collectionId: "3" }, output: { copies: 13 } },
  putIn: {
    input: { collectionId: "7", cards: [{ holdingId: "812", quantity: 1 }] },
    output: { copies: 1, show: ["812"] },
    refusals: {
      notEnoughFree: { free: 0, owned: 1, collections: [{ collectionId: "3", name: "Preferite", copies: 1 }] },
      cardNotAccepted: { collectionId: "7", name: "La prima", limit: "set" },
    },
  },
  takeOut: { input: { collectionId: "7", cards: [{ holdingId: "4410", quantity: null }] }, output: { copies: 2 } },
  fill: { input: { collectionId: "7" }, output: { copies: 9, name: null } },
  moveCard: {
    input: { collectionId: "3", card: "71402", from: { page: 1, pocket: 3 }, to: { page: 2, pocket: 9 }, other: null },
    output: {},
  },
  keepOrder: { input: { collectionId: "3", order: "value" }, output: {} },
  backToArrival: { input: { collectionId: "3" }, output: {} },
};
