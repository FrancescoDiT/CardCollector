// What a collection takes, as the screens need it.
import type { z } from "zod";
import type { SetChoice, Takes } from "@/contracts/collections.ts";
import type { Game } from "@/contracts/values.ts";

export type OneGame = z.output<typeof Game>;
export type Taken = z.output<typeof Takes>;

/** The colours that the window of a collection offers. */
export const COVER_HUES = [10, 45, 85, 130, 160, 190, 230, 265, 305, 345] as const;

/** A set to complete that was chosen in the window. `cards` are its places. */
export type Goal = { choice: z.output<typeof SetChoice>; name: string; games: readonly OneGame[]; cards: number };

/** The games of the only cards that a collection takes. None when it takes all of them. */
export const gamesOf = (takes: Taken): readonly OneGame[] => (takes.kind === "all" ? [] : takes.kind === "game" ? [takes.game] : takes.kind === "set" ? [takes.set.game] : takes.customSet.games);

/** The name of the set to complete, for a sentence. Null without one. */
export const setIn = (takes: Taken) => (takes.kind === "set" ? takes.set.name.text : takes.kind === "customSet" ? takes.customSet.name : null);

/** The set to complete as the window has it, with its number of places. */
export function goalOf(takes: Taken, cards: number): Goal | null {
  const [name, games] = [setIn(takes) ?? "", gamesOf(takes)];
  if (takes.kind === "set") return { choice: { kind: "set", setId: takes.set.setId }, name, games, cards };
  if (takes.kind === "customSet") return { choice: { kind: "customSet", customSetId: takes.customSet.customSetId }, name, games, cards };
  return null;
}
