import type { z } from "zod";
import type { PricedVersion } from "../../../src/contracts/cards-in-common.ts";
import type * as catalogue from "../../../src/contracts/catalogue.ts";
import type { Examples } from "./example.ts";
import { dragon, dragonite, dragons, firstEdition, pokemon151, unlimited } from "./things.ts";

/** Yu-Gi-Oh! sources do not say who drew the card. */
const foundDragon: z.input<typeof catalogue.FoundCard> = {
  ...dragon,
  otherName: { text: "Blue-Eyes White Dragon", lang: "en" },
  artist: null,
  lowest: "24.90",
  manyVersions: true,
  copies: 4,
  wishes: 0,
  alert: true,
};
/** The two names are the same, so there is no other name. */
const foundDragonite: z.input<typeof catalogue.FoundCard> = {
  ...dragonite,
  otherName: null,
  artist: "Shigenori Negishi",
  lowest: "0.35",
  manyVersions: true,
  copies: 0,
  wishes: 1,
  alert: false,
};
const versions: z.input<typeof PricedVersion>[] = [
  { ...unlimited, price: "24.90" },
  { ...firstEdition, price: "289.00" },
];

export const examples: Examples<typeof catalogue> = {
  search: {
    input: { query: "drago bianco", game: "yugioh" },
    output: { items: [foundDragon], page: 1, pages: 1, total: 1, elsewhere: 0 },
  },
  searchForSet: {
    input: { query: "dragonite", game: "pokemon" },
    output: { foundBy: "name", total: 1, items: [foundDragonite], all: ["98411"], around: null },
  },
  cards: { input: { printingIds: ["98411", "40211"] }, output: { cards: [foundDragon, foundDragonite] } },
  versions: {
    input: { printingId: "40211" },
    output: {
      card: foundDragon,
      versions,
      languages: [
        { lang: "it", code: "LDD-I001", picture: true },
        { lang: "en", code: "LOB-001", picture: true },
        { lang: "de", code: "LOB-G001", picture: false },
      ],
    },
  },
  byCode: { input: { set: "LDD", number: "I001" }, output: { knownSet: true, cards: [{ ...foundDragon, versions }] } },
  everything: {
    input: { query: "drago", game: null },
    output: {
      owned: [{ ...dragon, copies: 4 }],
      inList: 1,
      others: [{ ...dragonite, copies: 0 }],
      sets: [],
      customSets: [{ ...dragons, cards: 38 }],
      collections: [{ collectionId: "12", name: "I miei draghi", hue: 215, copies: 9 }],
    },
  },
  opened: {
    input: {
      things: [
        { kind: "set", setId: "1217" },
        { kind: "card", printingId: "40211" },
        { kind: "collection", collectionId: "15" },
      ],
    },
    // The collection was deleted meanwhile.
    output: {
      things: [
        { kind: "set", set: pokemon151 },
        { kind: "card", card: { ...dragon, copies: 4 } },
      ],
    },
  },
};
