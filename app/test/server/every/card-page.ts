import * as cardPage from "@/server/card-page/card-page.ts";
import { version } from "../cards.ts";
import { samples } from "../every.ts";

/** One owned card of each game, one whose only copy was lost, one that was never owned, and one that the source has taken away. */
const cards = async () =>
  (await Promise.all([version("LOB-005", "first"), version("MEW 006"), version("fin 115", "foil"), version("mrd 5"), version("BS 4", "holo unlimited"), version("NECH-EN099")]))
    .map(({ printingId }) => ({ printingId }));

export default samples(cardPage, {
  head: { inputs: cards },
  prices: { inputs: async () => (await cards()).flatMap((card) => [{ ...card, days: 30 as const }, { ...card, days: 365 as const }]) },
  copies: { inputs: cards },
  movements: { inputs: async () => (await cards()).flatMap((card) => [card, { ...card, page: 2 }]) },
  otherPrintings: { inputs: async () => (await cards()).flatMap((card) => [card, { ...card, page: 2 }]) },
});
