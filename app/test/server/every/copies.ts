import { daysFrom } from "@/jobs/prices/days.ts";
import * as copies from "@/server/copies/copies.ts";
import { version } from "../cards.ts";
import { samples } from "../every.ts";

const magician = () => version("LOB-005", "first");
const kind = { lang: "it", condition: "NM", quantity: 1, kind: "pack" } as const;

/** The things in the order in which test/database/people.ts makes them. The first three movements are of the magicians: two bought, two from a pack, one sold. */
export default samples(copies, {
  form: { inputs: async () => [{ printingId: (await magician()).printingId }, { printingId: (await version("MEW 006")).printingId }] },
  wishForm: { inputs: ({ WishId }) => WishId.map((wishId) => ({ wishId })) },
  dayPrices: {
    inputs: async ({ who: { today } }) => {
      const { printingId } = await magician();
      return [{ printingId, day: today }, { printingId, day: daysFrom(today, -30) }, { printingId, day: "1999-12-31" }];
    },
  },
  add: {
    inputs: async ({ who: { today }, WishId: [empty, , full], CollectionId: [favourites, expansion] }) => {
      const [owned, wanted, other] = [await magician(), await version("BS 4", "holo unlimited"), await version("MEW 151")];
      return [
        { ...kind, variantId: owned.variantId },
        { ...kind, variantId: owned.variantId, lang: "de", quantity: 3, kind: "purchase", day: daysFrom(today, -400), price: { amount: "12.50", currency: "USD" }, note: "From a shop", collectionId: favourites },
        { ...kind, variantId: other.variantId, collectionId: expansion!, wishId: empty },
        { ...kind, variantId: wanted.variantId, condition: "EX", wishId: full!, collectionId: favourites },
      ];
    },
    foreign: { wishId: "wishGone" },
  },
  justAdded: { inputs: ({ ChangeId: [since] }) => [{ since }] },
  available: { inputs: ({ who: { today }, HoldingId }) => HoldingId.flatMap((holdingId) => [{ holdingId }, { holdingId, day: daysFrom(today, -90) }]) },
  remove: {
    inputs: ({ who: { today }, HoldingId: [magicians] }) => [
      { holdingId: magicians, quantity: 2, kind: "sale" }, { holdingId: magicians, quantity: 1, kind: "loss", day: daysFrom(today, -200) }],
  },
  history: {
    inputs: () => [{}, { game: "pokemon" }, { search: "mago lob" }, { kind: "sale" }, { days: 30 }, { game: "yugioh", search: "lob", kind: "purchase", days: 365 }, { page: 9 }, { search: "nobody has this" }],
  },
  importRows: { inputs: ({ ImportId: [importId] }) => [{ importId }, { importId, game: "pokemon", search: "red", kind: "purchase", days: 365 }, { importId, days: 7 }, { importId, page: 2 }] },
  cancelMovement: { inputs: ({ MovementId: [bought, , sold, , , , , , ofTheFile] }) => [{ movementId: bought }, { movementId: sold! }, { movementId: ofTheFile! }] },
  cancelImport: { inputs: ({ ImportId }) => ImportId.map((importId) => ({ importId })) },
});
