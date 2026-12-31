import { db, sql } from "@/server/db.ts";
import * as collections from "@/server/collections/collections.ts";
import { version } from "../cards.ts";
import { samples, type Things } from "../every.ts";

/** The collections, in the order in which test/database/people.ts makes them: without limits, an expansion of Pokémon, a custom set, only Magic. */
const all = ({ CollectionId }: Things) => CollectionId.map((collectionId) => ({ collectionId }));
const magician = () => version("LOB-005", "first");
/** Copies in a list that are not there any more are only not found. */
const foreign = { "find[]": "ignored" };

export default samples(collections, {
  list: { inputs: () => [{}, { game: "pokemon" }] },
  pool: { inputs: () => [{}, { game: "magic" }] },
  names: { inputs: () => [{}] },
  one: { inputs: (mine) => [...all(mine), ...all(mine).map((one) => ({ ...one, game: "magic" as const }))] },
  binder: {
    inputs: (mine) => [
      ...all(mine), { collectionId: mine.CollectionId[0], game: "magic", order: "value", search: "seph", find: mine.HoldingId }, { collectionId: mine.CollectionId[1]!, from: 90, pages: 2 },
      { collectionId: mine.CollectionId[2]!, game: "yugioh", missing: false, grey: true },
    ],
    foreign,
  },
  copies: {
    inputs: (mine) => [
      ...all(mine), { collectionId: mine.CollectionId[1]!, search: "charizard", find: mine.HoldingId }, { collectionId: mine.CollectionId[0], order: "recent", page: 3 }],
    foreign,
  },
  kinds: { inputs: async ({ CollectionId: [collectionId] }) => [{ collectionId, variantId: (await magician()).variantId }] },
  offer: {
    inputs: (mine) => [
      ...all(mine), ...(["value", "name", "number", "recent"] as const).map((order) => ({ collectionId: mine.CollectionId[0], order, search: "a" })),
      { collectionId: mine.CollectionId[2]!, page: 5 }],
  },
  preview: {
    inputs: async ({ CollectionId: [collectionId], CustomSetId: [customSetId] }) => [
      { collectionId, completes: { kind: "customSet", customSetId } }, { collectionId, completes: { kind: "set", setId: (await magician()).setId } }, { collectionId, completes: null }],
  },
  takingCard: { inputs: async () => [{ printingId: (await magician()).printingId }, { printingId: (await version("MEW 151")).printingId }] },
  takingCopies: { inputs: ({ HoldingId }) => [{ holdingIds: HoldingId }] },
  setsToComplete: { inputs: () => [{}, { game: "pokemon", search: "151" }, { search: "list", page: 2 }] },

  create: {
    inputs: async ({ CustomSetId: [customSetId] }) => [
      { name: "All", description: "", hue: 10, takes: { kind: "all" } }, { name: "Magic", description: "Only lands", hue: 80, takes: { kind: "game", game: "magic" } },
      { name: "Blue Eyes", description: "", hue: 200, takes: { kind: "set", setId: (await magician()).setId } }, { name: "To find", description: "", hue: 0, takes: { kind: "customSet", customSetId } },
    ],
  },
  update: {
    inputs: async ({ CollectionId: [favourites, , wanted, lands], PlaceId: [box], CustomSetId: [customSetId] }) => [
      { collectionId: favourites, name: "Another name", description: "", hue: 0, placeId: box },
      { collectionId: favourites, completes: { kind: "customSet", customSetId }, leaving: 1 }, // the card that is not in the list
      { collectionId: wanted!, completes: null, placeId: box },
      { collectionId: lands!, completes: { kind: "set", setId: (await version("fin 300")).setId } },
    ],
  },
  remove: { inputs: all },
  putIn: {
    inputs: ({ CollectionId: [favourites], HoldingId: [magicians, others] }) => [
      { collectionId: favourites, cards: [{ holdingId: magicians, quantity: 2 }, { holdingId: others!, quantity: 1 }] }],
  },
  takeOut: {
    inputs: ({ CollectionId: [favourites], HoldingId: [first, , , , second] }) => [
      { collectionId: favourites, cards: [{ holdingId: first, quantity: 1 }, { holdingId: second!, quantity: null }] }],
  },
  fill: { inputs: ({ CollectionId: [, , wanted] }) => [{ collectionId: wanted! }, { collectionId: wanted!, game: "yugioh" }] },
  moveCard: { inputs: async ({ CollectionId: [collectionId] }) => [{ collectionId, card: (await magician()).variantId, from: { page: 1, pocket: 1 }, to: { page: 2, pocket: 4 }, other: null }] },
  keepOrder: { inputs: ({ CollectionId: [collectionId] }) => [{ collectionId, order: "name" }, { collectionId, order: "recent" }] },
  backToArrival: {
    inputs: async ({ CollectionId: [collectionId] }) => {
      // Everybody starts with the cards in the order they came in
      await sql`UPDATE portfolio.binder_pocket SET pocket = 9 WHERE collection_id = ${collectionId} AND page = 1 AND pocket = 1`.execute(db);
      return [{ collectionId }];
    },
  },
});
