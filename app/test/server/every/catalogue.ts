import * as catalogue from "@/server/catalogue/catalogue.ts";
import { version } from "../cards.ts";
import { samples } from "../every.ts";

const magician = async () => (await version("LOB-005", "first")).printingId;

export default samples(catalogue, {
  search: {
    inputs: ({ CollectionId: collections }) => [{ query: "drago bianco" }, { query: "-" }, { query: "mew 006", game: "magic" }, ...collections.map((collectionId) => ({ query: "a", collectionId }))],
  },
  searchForSet: { inputs: () => [{ query: "drag" }, { query: "secret rare", game: "yugioh" }, { query: "nobody has this" }] },
  cards: { inputs: async () => [{ printingIds: [(await version("fin 115", "foil")).printingId, await magician(), "999999999"] }] },
  versions: { inputs: async () => [{ printingId: await magician() }] },
  byCode: { inputs: () => [{ set: "LOB", number: "IT005" }, { set: "ra05", number: "057" }, { set: "MEW199/165", number: null }, { set: "NOBODY", number: "1" }] },
  everything: { inputs: () => [{ query: "blue" }, { query: "red", game: "magic" }, { query: "-" }] },
  opened: {
    inputs: async ({ CollectionId: [collectionId], CustomSetId: [customSetId] }) => {
      const { printingId, setId } = await version("LOB-005", "first");
      return [
        { things: [{ kind: "collection", collectionId }, { kind: "card", printingId }, { kind: "set", setId }, { kind: "customSet", customSetId }] },
        { things: [{ kind: "collection", collectionId }] },
      ];
    },
    foreign: { "things[].collectionId": "ignored", "things[].customSetId": "ignored" },
  },
});
