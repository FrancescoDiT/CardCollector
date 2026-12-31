import * as wishes from "@/server/wishes/wishes.ts";
import { version } from "../cards.ts";
import { samples } from "../every.ts";

/** The wishes in the order in which test/database/people.ts makes them: an empty one, one that has reached its limit, one with every field. */
const magician = () => version("LOB-005", "first");
const everything = { lang: "it", condition: "EX", limit: { amount: "12.50", currency: "USD" }, kind: "purchase", paid: { amount: "9.00", currency: "EUR" }, note: "From a friend" } as const;

export default samples(wishes, {
  counts: { inputs: () => [{}, { game: "magic" }] },
  list: {
    inputs: async () => [
      ...(["added", "limit", "price", "name"] as const).map((order) => ({ order })), { game: "pokemon" }, { printingId: (await version("fin 116")).printingId }, { page: 7 }],
  },
  totals: { inputs: () => [{}, { game: "yugioh" }] },
  one: { inputs: ({ WishId }) => WishId.map((wishId) => ({ wishId })) },
  add: {
    inputs: async ({ CollectionId: [collectionId] }) => {
      const { printingId, variantId } = await magician();
      return [{ printingId }, { printingId, copies: 3 }, { printingId, variantId, collectionId, ...everything }];
    },
  },
  change: {
    inputs: async ({ WishId: [empty, reached, full], CollectionId: [collectionId] }) => {
      const { printingId, variantId } = await magician();
      return [{ wishId: empty, collectionId, ...everything }, { wishId: reached!, note: "Soon" }, { wishId: full!, printingId, variantId }];
    },
  },
  oneMore: { inputs: ({ WishId }) => WishId.map((wishId) => ({ wishId })) },
  remove: { inputs: ({ WishId }) => [{ wishIds: WishId }], foreign: { "wishIds[]": "ignored" } },
  alerts: { inputs: () => [{}, { game: "magic" }, { page: 2 }] },
  alertForm: { inputs: async () => [{ printingId: (await magician()).printingId }, { printingId: (await version("MEW 151")).printingId }] },
  createAlert: { inputs: async () => [{ variantId: (await version("MEW 006")).variantId, direction: "above", threshold: { amount: "20.00", currency: "EUR" } }] },
  changeAlert: {
    inputs: ({ AlertId: [waiting, reached] }) => [
      { alertId: waiting, active: false }, { alertId: waiting, direction: "below" }, { alertId: reached!, threshold: { amount: "9.99", currency: "USD" } }, { alertId: reached!, active: true }],
  },
  removeAlert: { inputs: ({ AlertId }) => AlertId.map((alertId) => ({ alertId })) },
});
