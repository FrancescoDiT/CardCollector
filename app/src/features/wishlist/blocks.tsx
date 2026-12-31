import "server-only";
import { cache } from "react";
import type { Scope } from "@/lib/game.ts";
import { pageData } from "@/server/next.ts";
import * as server from "@/server/wishes/wishes.ts";
import { AlertList } from "./alert-list.tsx";
import type { Order } from "./choices.ts";
import type { AlertDoors, WishDoors } from "./doors.ts";
import { WishList } from "./wish-list.tsx";
import { Nothing, Tell } from "./wishlist-screen.tsx";

const countsOf = cache((game: Scope) => pageData((viewer) => server.counts(viewer, { game })));

/** The numbers of the two tabs. */
export const Counts = async ({ game }: { game: Scope }) => <Tell counts={await countsOf(game)} />;

export async function Wishes({ game, order, doors }: { game: Scope; order: Order; doors: WishDoors }) {
  const { wishes: { here, everywhere } } = await countsOf(game);
  if (here === 0) return <Nothing of="wishes" game={game} elsewhere={everywhere > 0} />;
  const input = { game, order, page: 1 };
  const [first, totals] = await Promise.all([pageData((viewer) => server.list(viewer, input)), pageData((viewer) => server.totals(viewer, { game }))]);
  return <WishList key={`${game} ${order}`} input={input} first={first} totals={totals} doors={doors} />;
}

export async function Alerts({ game, doors }: { game: Scope; doors: AlertDoors }) {
  const { alerts: { here, everywhere } } = await countsOf(game);
  if (here === 0) return <Nothing of="alerts" game={game} elsewhere={everywhere > 0} />;
  const input = { game, page: 1 };
  return <AlertList key={game} input={input} first={await pageData((viewer) => server.alerts(viewer, input))} doors={doors} />;
}
