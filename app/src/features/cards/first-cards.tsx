import "server-only";
import { startFor } from "@/components/binder/pockets.ts";
import type { CardListAddress } from "@/contracts/cards.ts";
import { binder, list, savedFilters } from "@/server/cards/cards.ts";
import { pageData } from "@/server/next.ts";
import { Cards, type First } from "./cards.tsx";
import { SavedFilters } from "./saved-filters.tsx";
import type { Totals, View } from "./screen.ts";

/** The first cards of one view, for the block with the cards and for the title. The browser reads the other pages, and the same ones again when a choice changes. */
export async function firstAnswer({ filters, game, sort, direction, page }: CardListAddress, view: View): Promise<First> {
  const question = { filters, game, sort, direction };
  if (view === "binder") {
    const input = { ...question, from: startFor(page), pages: 8 };
    return { pockets: { input, data: await pageData((viewer) => binder(viewer, input)) }, rows: undefined };
  }
  const input = { ...question, page: 1 };
  return { rows: { input, data: await pageData((viewer) => list(viewer, input)) }, pockets: undefined };
}

export const FirstCards = async (first: Promise<First>) => <Cards first={await first} />;

export async function firstTotals(first: Promise<First>): Promise<Totals> {
  const { rows, pockets } = await first;
  const { filters, gone, names, summary, empty } = (rows ?? pockets).data;
  return { filters, gone, names, summary, empty };
}

export async function FirstSaved({ game }: CardListAddress) {
  return <SavedFilters drawn={{ input: { game }, data: await pageData((viewer) => savedFilters(viewer, { game })) }} />;
}
