import "server-only";
import type { Scope } from "@/lib/game.ts";
import { history } from "@/server/copies/copies.ts";
import { pageData } from "@/server/next.ts";
import { questionOf, type Filters } from "./choices.ts";
import { MovementList } from "./movement-list.tsx";

/** The list, with its first page. The browser reads the others, and this one again when a filter changes. */
export async function FirstMovements({ game, filters }: { game: Scope; filters: Filters }) {
  const input = questionOf(game, filters, 1);
  return <MovementList drawn={{ input, data: await pageData((viewer) => history(viewer, input)) }} />;
}
