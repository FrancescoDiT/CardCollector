import type * as places from "../../../src/contracts/places.ts";
import type { Examples } from "./example.ts";
import { blueBinder, box } from "./things.ts";

export const examples: Examples<typeof places> = {
  list: {
    input: {},
    output: {
      places: [
        { ...blueBinder, copies: 180, freeCopies: 0, collections: [{ collectionId: "7", name: "La prima" }] },
        { ...box, copies: 342, freeCopies: 342, collections: [] },
      ],
      withoutPlace: 25688,
    },
  },
  create: {
    input: { name: "Scatola 2", kind: "box" },
    output: { place: { placeId: "9", name: "Scatola 2", kind: "box", copies: 0, freeCopies: 0, collections: [] } },
  },
  update: { input: { placeId: "9", name: "Sotto la scrivania", kind: "box" }, output: {} },
  remove: { input: { placeId: "2" }, output: { freeCopies: 342, collections: 0 } },
  putAway: { input: { holdingIds: ["1201", "1202"], placeId: "2", note: "seconda fila" }, output: { cards: 2, copies: 5 } },
};
