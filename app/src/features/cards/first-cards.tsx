import "server-only";
import { startFor } from "@/components/binder/pockets.ts";
import type { CardListAddress } from "@/contracts/cards.ts";
import { binder, list, savedFilters } from "@/server/cards/cards.ts";
import { pageData } from "@/server/next.ts";
import { Cards } from "./cards.tsx";
import type { View } from "./screen.ts";

/** The cards of one view, and the saved filters above them. The browser reads the other pages, and the same ones again when a choice changes. */
export async function FirstCards({ address: { filters, game, sort, direction, page }, view }: { address: CardListAddress; view: View }) {
  const question = { filters, game, sort, direction };
  const [first, saved] = await Promise.all([
    view === "binder" ? firstPockets({ ...question, from: startFor(page), pages: 8 }) : firstRows({ ...question, page: 1 }),
    pageData((viewer) => savedFilters(viewer, { game })),
  ]);
  return <Cards first={first} saved={{ input: { game }, data: saved }} />;
}

const firstRows = async (input: Parameters<typeof list>[1]) => ({ rows: { input, data: await pageData((viewer) => list(viewer, input)) }, pockets: undefined });
const firstPockets = async (input: Parameters<typeof binder>[1]) => ({ pockets: { input, data: await pageData((viewer) => binder(viewer, input)) }, rows: undefined });
