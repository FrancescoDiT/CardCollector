import type * as deletedUsers from "../../../src/contracts/deleted-users.ts";
import type { Examples } from "./example.ts";

const hobbit = { setId: "1711", game: "magic", code: "HOB", name: { text: "The Hobbit", lang: "en" }, releasedOn: "2026-08-14", symbol: true } as const;

export const examples: Examples<typeof deletedUsers> = {
  list: {
    input: {},
    output: {
      users: [
        { userId: "3", name: "drago92", deletedAt: "2026-12-06T19:22:08.410Z", copies: 96, value: { value: "0.00", priced: 0, unpriced: 96 } },
        { userId: "2", name: "contea.verde", deletedAt: "2026-10-21T08:03:51.007Z", copies: 58, value: { value: "214.30", priced: 57, unpriced: 1 } },
      ],
    },
  },
  user: {
    input: { userId: "2" },
    output: {
      userId: "2",
      name: "contea.verde",
      registeredAt: "2026-02-17T21:40:33.128Z",
      deletedAt: "2026-10-21T08:03:51.007Z",
      copies: 58,
      cards: 41,
      collections: 2,
      value: { value: "214.30", priced: 57, unpriced: 1 },
    },
  },
  cards: {
    input: { userId: "2", page: 1, search: "gandalf" },
    output: {
      items: [
        {
          holdingId: "1204",
          printing: {
            printingId: "88120",
            cardId: "51007",
            game: "magic",
            name: { text: "Gandalf, viandante bianco", lang: "it" },
            set: hobbit,
            number: "14",
            code: "HOB 14",
            rarity: { code: "mythic", name: "Mythic Rare", tier: 5 },
            picture: { lang: "it" },
          },
          rarityTells: false,
          version: { variantId: "140233", finish: "foil", edition: "none", detail: "", size: "standard" },
          lang: "it",
          condition: "NM",
          copies: 2,
          value: "24.80",
          collections: ["Commander"],
          photos: ["310", "311"],
        },
      ],
      page: 1,
      pages: 1,
      total: 1,
    },
  },
  collections: {
    input: { userId: "2" },
    output: {
      items: [
        {
          collectionId: "31",
          name: "Commander",
          description: "",
          hue: 210,
          takes: { kind: "set", set: hobbit },
          createdAt: "2026-03-02T17:15:09.640Z",
          copies: 24,
          value: { value: "131.75", priced: 24, unpriced: 0 },
        },
        {
          collectionId: "34",
          name: "Dragons",
          description: "All with wings",
          hue: 10,
          takes: { kind: "customSet", customSet: { customSetId: "7", name: "Dragons", games: ["pokemon", "magic"] } },
          createdAt: "2026-05-11T09:48:27.955Z",
          copies: 9,
          value: { value: "40.10", priced: 8, unpriced: 1 },
        },
      ],
      page: 1,
      pages: 1,
      total: 2,
    },
  },
  customSets: {
    input: { userId: "2" },
    output: {
      items: [
        {
          customSetId: "7",
          name: "Dragons",
          description: "",
          games: ["pokemon", "magic"],
          createdAt: "2026-05-11T09:47:58.302Z",
          cards: 24,
          owned: 9,
        },
      ],
      page: 1,
      pages: 1,
      total: 1,
    },
  },
  movements: {
    input: { userId: "2" },
    output: {
      items: [
        {
          movementId: "20931",
          day: "2026-10-18",
          kind: "purchase",
          card: { text: "Charizard ex", lang: "en" },
          change: 1,
          price: { typed: { amount: "35.00", currency: "USD" }, amount: "29.87" },
        },
        { movementId: "20877", day: "2026-10-02", kind: "sale", card: { text: "Gandalf, viandante bianco", lang: "it" }, change: -2, price: null },
      ],
      page: 1,
      pages: 1,
      total: 2,
    },
  },
  photo: { input: { userId: "2", photoId: "310", size: "small" }, output: null },
  exportAll: { input: { userId: "2" }, output: null },
  exportCards: { input: { userId: "2" }, output: null },
  reactivate: { input: { userId: "2" }, output: {} },
  erase: {
    input: { userId: "2", password: "a binder with nine pockets" },
    output: {},
    refusals: { mustWait: { until: "2026-12-24T07:31:30.000Z" } },
  },
};
