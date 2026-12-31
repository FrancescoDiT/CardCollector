import * as customSets from "@/server/custom-sets/custom-sets.ts";
import { db, sql } from "@/server/db.ts";
import { version } from "../cards.ts";
import { samples } from "../every.ts";

/** The one custom set of a person (test/database/people.ts): Ash Blossom, the magician, Sephiroth and MEW 151. The collection "wanted" completes it with one Ash Blossom inside. */
const listOf = async (customSetId: string) =>
  (await sql<{ p: string }>`SELECT printing_id::text AS p FROM portfolio.custom_set_card WHERE custom_set_id = ${customSetId} ORDER BY position`.execute(db)).rows.map(({ p }) => p);

export default samples(customSets, {
  list: { inputs: () => [{}, { game: "pokemon", search: "find", ownedOnly: true }, { search: "nothing like this" }] },
  one: { inputs: ({ CustomSetId: [customSetId] }) => [{ customSetId }] },
  checklist: { inputs: ({ CustomSetId: [customSetId] }) => [{ customSetId }, { customSetId, show: "owned" }, { customSetId, show: "missing" }, { customSetId, page: 3 }] },
  missing: { inputs: ({ CustomSetId: [customSetId] }) => [{ customSetId }] },
  draft: {
    inputs: ({ CustomSetId: [customSetId], CollectionId }) => [
      { from: { kind: "nothing" } }, { from: { kind: "customSet", customSetId } }, ...CollectionId.map((collectionId) => ({ from: { kind: "collection" as const, collectionId } }))],
  },
  create: { inputs: async () => [{ name: "Another one", description: "", cards: [(await version("BS 4")).printingId, (await version("LOB-005")).printingId] }] },
  update: {
    inputs: async ({ CustomSetId: [customSetId] }) => {
      const cards = await listOf(customSetId);
      return [
        { customSetId, name: "Another name", description: "", cards }, { customSetId, name: "Another name", description: "Upside down", cards: cards.toReversed() },
        { customSetId, name: "Without the first", description: "", cards: [...cards.slice(1), (await version("BS 4")).printingId], leaving: 1 },
      ];
    },
  },
  wishMissing: {
    inputs: async ({ CustomSetId: [customSetId] }) => {
      // Everybody has already wished for the one that is missing
      await sql`INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position) VALUES (${customSetId}, ${(await version("BS 5")).printingId}, 9)
        ON CONFLICT DO NOTHING`.execute(db);
      return [{ customSetId }];
    },
  },
  remove: { inputs: ({ CustomSetId: [customSetId] }) => [{ customSetId }] },
});
