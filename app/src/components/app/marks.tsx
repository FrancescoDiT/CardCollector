import type { z } from "zod";
import type { Game } from "@/contracts/values.ts";
import { cn } from "@/lib/utils.ts";

type OneGame = z.output<typeof Game>;

export const GAME_COLOR: Readonly<Record<OneGame, string>> = { yugioh: "var(--game-yugioh)", pokemon: "var(--game-pokemon)", magic: "var(--game-magic)" };

const SHAPE: Readonly<Record<OneGame, string>> = {
  yugioh: "M8 1.6c.5 0 .9.3 1.2.7l5.6 9.8c.6 1-.1 2.3-1.2 2.3H2.4c-1.1 0-1.8-1.3-1.2-2.3l5.6-9.8c.3-.4.7-.7 1.2-.7Z",
  pokemon: "M8 1a7 7 0 1 1 0 14A7 7 0 0 1 8 1Zm0 4.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Z",
  magic: "M7.3 1.3a1.2 1.2 0 0 1 1.4 0l5.7 4.2c.4.3.6.8.4 1.3l-2.2 6.7c-.1.5-.6.9-1.1.9h-7c-.5 0-1-.4-1.1-.9L1.2 6.8c-.2-.5 0-1 .4-1.3l5.7-4.2Z",
};
/** One shape for each game, so a game is never told by its colour alone: triangle, circle, pentagon. They are not the logos. The name of the game goes beside it. */
export function GameMark({ game, className }: { game: OneGame; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn("size-4 shrink-0", className)} fill={GAME_COLOR[game]}>
      <path fillRule="evenodd" d={SHAPE[game]} />
    </svg>
  );
}
