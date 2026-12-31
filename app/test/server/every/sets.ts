import * as sets from "@/server/sets/sets.ts";
import { version } from "../cards.ts";
import { samples } from "../every.ts";

const setOf = async (code: string, words?: string, which?: { rarity: string }) => ({ setId: (await version(code, words, which)).setId });
/** With copies and a collection, with a withdrawn card, with cards that the source does not list yet, still to come. */
const SETS = async () => [await setOf("MEW 006"), await setOf("NECH-EN010", "first"), await setOf("SGX3-ENA01"), await setOf("hob 247", "normal")];
const bothWays = async () => (await SETS()).flatMap((set) => [set, { ...set, countBy: "version" as const }]);

export default samples(sets, {
  counts: { inputs: () => [{}, { game: "pokemon" }] },
  list: {
    inputs: () => [
      { part: "released" }, { part: "coming" }, { part: "released", game: "magic", ownedOnly: true }, { part: "released", search: "ldd-i leggenda" }, { part: "coming", page: 9 }],
  },
  progress: { inputs: () => [{}, { game: "yugioh" }, { page: 2 }] },
  one: { inputs: SETS },
  completion: { inputs: bothWays },
  checklist: { inputs: async () => [...(await bothWays()), { ...(await setOf("MEW 006")), show: "owned" }, { ...(await setOf("MEW 006")), show: "missing", page: 2 }] },
  missing: { inputs: bothWays },
  wishMissing: { inputs: bothWays },
  remind: { inputs: async () => [{ ...(await setOf("hob 247", "normal")), on: false }, { ...(await setOf("TMRW-EN001")), on: true }] },
});
