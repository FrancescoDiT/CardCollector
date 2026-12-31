import type { z } from "zod";
import type * as cards from "../../../src/contracts/cards.ts";
import type { Examples } from "./example.ts";
import { blueBinder, box, dragon, firstEdition, legend, unlimited } from "./things.ts";

const none: Required<z.input<typeof cards.Filters>> = {
  query: "",
  sets: [],
  collections: [],
  free: false,
  places: [],
  languages: [],
  rarities: [],
  conditions: [],
  finishes: [],
};
/** "drago" in one expansion, only the copies that are in the box. */
const inTheBox = { ...none, query: "drago", sets: ["311"], places: ["2"] };
const names = { sets: [legend], collections: [], places: [box], rarities: [] };

/** Four copies, and two of them are in the box. The totals are only of those two. */
const around: Pick<z.input<typeof cards.list.output>, "filters" | "gone" | "names" | "summary" | "empty"> = {
  filters: inTheBox,
  gone: { collections: 0, places: 0 },
  names,
  summary: { cards: 1, copies: 2, owned: 4, value: { value: "313.90", priced: 2, unpriced: 0 } },
  empty: null,
};

export const examples: Examples<typeof cards> = {
  list: {
    input: { filters: { query: "drago", sets: ["311"], places: ["2"] }, game: "yugioh", sort: "value", page: 1 },
    output: {
      items: [
        { holdingId: "1201", printing: dragon, version: firstEdition, lang: "it", condition: "NM", copies: 3, free: 1, price: "289.00", value: "867.00" },
        { holdingId: "1202", printing: dragon, version: unlimited, lang: "it", condition: "EX", copies: 1, free: 1, price: "24.90", value: "24.90" },
      ],
      page: 1,
      pages: 1,
      total: 2,
      ...around,
    },
  },
  binder: {
    input: { filters: { query: "drago", sets: ["311"], places: ["2"] }, game: "yugioh", sort: "value", from: 1 },
    output: {
      pages: 1,
      sheets: [
        {
          page: 1,
          pockets: [
            { printing: dragon, version: firstEdition, lang: "it", copies: 1, price: "289.00", tells: ["version"] },
            { printing: dragon, version: unlimited, lang: "it", copies: 1, price: "24.90", tells: ["version"] },
          ],
        },
      ],
      pockets: 2,
      ...around,
    },
  },
  options: {
    input: { filters: { query: "drago", sets: ["311"], places: ["2"] }, game: "yugioh", groups: ["sets", "places", "languages"] },
    output: {
      sets: [
        { ...legend, cards: 1 },
        // It has owned cards, and none with "drago" in the box.
        { setId: "318", game: "yugioh", code: "SDK", name: { text: "Starter Deck: Kaiba", lang: "en" }, releasedOn: "2002-03-29", symbol: false, cards: 0 },
      ],
      collections: null,
      places: { none: 1, items: [{ ...box, cards: 1 }, { ...blueBinder, cards: 0 }] },
      languages: [
        { lang: "it", cards: 1 },
        { lang: "en", cards: 0 },
      ],
      rarities: null,
      conditions: null,
      finishes: null,
    },
  },
  ids: { input: { filters: { places: ["2"] }, game: null, sort: "name" }, output: { holdingIds: ["1201", "1202"], total: 2 } },
  selection: {
    input: { holdingIds: ["1201", "1202"], filters: { conditions: ["NM"] }, game: null },
    output: { rows: 2, copies: 4, free: 2, hidden: 1, places: [{ placeId: "2", free: 2 }] },
  },
  savedFilters: {
    input: { game: null },
    output: {
      savedFilters: [
        { savedFilterId: "3", name: "Da sistemare", filters: { ...none, free: true, places: ["none"] }, gone: { collections: 0, places: 0 }, cards: 214 },
        // Its place was deleted, so only the expansion is left.
        { savedFilterId: "5", name: "Drago Bianco nella scatola", filters: { ...none, sets: ["311"] }, gone: { collections: 0, places: 1 }, cards: 58 },
      ],
      names: { sets: names.sets, collections: [], places: [], rarities: [] },
    },
  },
  saveFilter: { input: { name: "Doppi da vendere", filters: { free: true, conditions: ["MT", "NM"] } }, output: { savedFilterId: "9" } },
  renameFilter: { input: { savedFilterId: "9", name: "Doppi in ottimo stato" }, output: {} },
  changeFilter: { input: { savedFilterId: "9", filters: { free: true, conditions: ["MT", "NM"], languages: ["it"] } }, output: {} },
  removeFilter: { input: { savedFilterId: "9" }, output: {} },
};
