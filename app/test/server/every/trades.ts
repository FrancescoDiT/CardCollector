import * as trades from "@/server/trades/trades.ts";
import { version } from "../cards.ts";
import { samples } from "../every.ts";

const filters = [{}, { game: "yugioh" as const }, { lang: "it" as const }, { game: "magic" as const, lang: "ja" as const }];

export default samples(trades, {
  summary: { inputs: () => filters },
  list: { inputs: () => [...filters, { page: 9 }] },
  leftOut: { inputs: () => [{}, { game: "magic" }, { page: 2 }] },
  text: { inputs: () => filters },
  leaveOut: { inputs: async () => [{ variantId: (await version("LOB-005", "first")).variantId }] },
  putBack: { inputs: async () => [{ variantId: (await version("fin 300")).variantId }] },
});
