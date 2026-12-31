import type { z } from "zod";
import { FilterGroup, type Filters } from "@/contracts/cards.ts";
import * as cards from "@/server/cards/cards.ts";
import { version } from "../cards.ts";
import { samples, type Things } from "../every.ts";

/** Something chosen in every filter but the rarity. The magician passes: a copy is in the binder with the favourites, and the free ones are in the box. */
const everyFilter = async ({ CollectionId: [favourites], PlaceId: [box, binder] }: Things): Promise<z.input<typeof Filters>> => ({
  query: "mago lob", sets: [(await version("LOB-005", "first")).setId], collections: ["none", favourites], free: true, places: ["none", binder!, box],
  languages: ["it"], conditions: ["NM", "MT"], finishes: ["normal-first"],
});
const nobody = { query: "nobody has this", languages: ["it" as const] };
/** What was chosen can have gone since, also what never was of this person. */
const foreign = { "filters.collections[]": "ignored", "filters.places[]": "ignored" };

export default samples(cards, {
  list: {
    inputs: async (mine) => [{ filters: {} }, { filters: await everyFilter(mine), sort: "value" }, { filters: nobody, game: "magic", sort: "number", direction: "desc", page: 2 }],
    foreign,
  },
  binder: { inputs: async (mine) => [{ filters: {} }, { filters: await everyFilter(mine), sort: "price", direction: "asc" }, { filters: {}, from: 90 }, { filters: nobody }], foreign },
  options: {
    inputs: async (mine) => [{ filters: {}, groups: [...FilterGroup.options] }, { filters: await everyFilter(mine), game: "yugioh", groups: ["collections", "places"] }],
    foreign,
  },
  ids: { inputs: async (mine) => [{ filters: {} }, { filters: await everyFilter(mine), sort: "price" }], foreign },
  selection: { inputs: async (mine) => [{ holdingIds: mine.HoldingId, filters: await everyFilter(mine) }], foreign: { ...foreign, "holdingIds[]": "ignored" } },
  savedFilters: { inputs: () => [{}, { game: "pokemon" }] },
  saveFilter: { inputs: async (mine) => [{ name: "To sort", filters: await everyFilter(mine) }], foreign },
  renameFilter: { inputs: ({ SavedFilterId: [savedFilterId] }) => [{ savedFilterId, name: "Another name" }] },
  changeFilter: { inputs: async (mine) => [{ savedFilterId: mine.SavedFilterId[0], filters: await everyFilter(mine) }], foreign },
  removeFilter: { inputs: ({ SavedFilterId: [savedFilterId] }) => [{ savedFilterId }] },
});
