import type * as customSets from "../../../src/contracts/custom-sets.ts";
import type { Examples } from "./example.ts";
import { charizard, dragon, dragons, firstEdition, holo } from "./things.ts";

export const examples: Examples<typeof customSets> = {
  list: {
    input: { game: "pokemon", search: "drag" },
    output: {
      customSets: [{ ...dragons, cards: 60, owned: 41, top: [dragon, charizard] }],
      all: 4,
    },
  },
  one: {
    input: { customSetId: "2" },
    output: {
      ...dragons,
      description: "Tutti i draghi con cui ho giocato",
      createdAt: "2026-12-23T21:05:44.031Z",
      cards: 60,
      owned: 41,
      value: { value: "806.40", priced: 47, unpriced: 3 },
      cost: { value: "212.95", priced: 18, unpriced: 1 },
      collections: [{ collectionId: "9", name: "Draghi in vetrina", hue: 10, have: 38 }],
    },
  },
  checklist: {
    input: { customSetId: "2", show: "all" },
    output: {
      items: [
        { printing: dragon, version: firstEdition, rarityTells: false, copies: 2, value: "241.00", lowest: "95.00", otherVersion: false, wishIds: [] },
        { printing: charizard, version: holo, rarityTells: false, copies: 0, value: null, lowest: "74.90", otherVersion: true, wishIds: ["31"] },
      ],
      page: 1,
      pages: 1,
      total: 2,
      counts: { all: 60, owned: 41, missing: 19, toWish: 18 },
    },
  },
  missing: {
    input: { customSetId: "2" },
    output: {
      cards: [{ code: charizard.code, name: charizard.name, setName: charizard.set.name, rarity: "Special Illustration Rare", lowest: "74.90" }],
    },
  },
  draft: {
    input: { from: { kind: "customSet", customSetId: "2" } },
    output: {
      name: "Draghi",
      description: "Tutti i draghi con cui ho giocato",
      cards: [
        { ...dragon, lowest: "95.00" },
        { ...charizard, lowest: "74.90" },
      ],
      leftOut: 0,
      otherNames: ["Prime carte", "Regali"],
    },
  },
  create: {
    input: { name: "Draghi", description: "", cards: ["40211", "98604"] },
    output: { customSetId: "2" },
  },
  update: {
    input: { customSetId: "2", name: "Draghi", description: "", cards: ["98604"], leaving: 1 },
    output: { copies: 1, collections: 1 },
    refusals: {
      cardsDoNotFit: {
        copies: 1,
        collections: [
          {
            collectionId: "9",
            name: "Draghi in vetrina",
            copies: 1,
            rows: [
              {
                holdingId: "4410",
                printing: dragon,
                version: firstEdition,
                lang: "it",
                condition: "EX",
                rarityTells: false,
                copies: 1,
              },
            ],
          },
        ],
      },
    },
  },
  wishMissing: { input: { customSetId: "2" }, output: { added: 18 } },
  remove: { input: { customSetId: "2" }, output: { collections: ["Draghi in vetrina"] } },
};
