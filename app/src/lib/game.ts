// The game chosen in the shell. It is in the address, `game=magic`, so the server knows it, and a reload and the way back keep it.
import type { z } from "zod";
import { GameScope } from "@/contracts/values.ts";

/** One game, or null for all of them. */
export type Scope = z.output<typeof GameScope>;

/** `gameIn(await searchParams)` in a page of the server. A game that does not exist is all of them. */
export const gameIn = (words: Readonly<Record<string, string | string[] | undefined>>): Scope => GameScope.catch(null).parse([words.game].flat().at(-1));
/** The same in the browser. It has a file of its own because a page of the server cannot load what calls the hooks of the router. */
export { useGame } from "./use-game.ts";

/** An address of the app with the chosen game. One that says its own game keeps it. */
export function withGame(address: string, game: Scope): string {
  const { pathname, searchParams, hash } = new URL(address, "http://app");
  if (game === null || searchParams.has("game")) return address;
  searchParams.set("game", game);
  return `${pathname}?${searchParams}${hash}`;
}
