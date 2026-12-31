import type { CSSProperties } from "react";
import { GAME_COLOR, GameMark } from "@/components/app/marks.tsx";
import { Game } from "@/contracts/values.ts";
import { cn } from "@/lib/utils.ts";
import { gamesOf, type OneGame, type Taken } from "./limits.ts";

/** The colour that the classes of a cover read. */
export const hueStyle = (hue: number) => ({ "--h": hue }) as CSSProperties;

/** The spine of a collection, beside its name. */
export function CoverSwatch({ hue, className }: { hue: number; className?: string }) {
  return (
    <span
      aria-hidden
      style={hueStyle(hue)}
      className={cn(
        "h-8 w-6 shrink-0 rounded-r-[4px] rounded-l-[2px] border-l-[5px] border-[oklch(0.5_0.08_var(--h))] bg-[oklch(0.76_0.075_var(--h))] dark:border-[oklch(0.36_0.06_var(--h))] dark:bg-[oklch(0.55_0.075_var(--h))]",
        className,
      )}
    />
  );
}

/** The games of the only cards that a collection takes. Nothing when it takes all of them. */
export const TakesMark = ({ takes, className }: { takes: Taken; className?: string }) => <GameMarks games={gamesOf(takes)} className={className} />;

/** The marks of some games, one beside the other. */
export const GameMarks = ({ games, className }: { games: readonly OneGame[]; className?: string }) =>
  games.length > 0 && <span aria-hidden className="inline-flex shrink-0 gap-0.5">{games.map((game) => <GameMark key={game} game={game} className={className} />)}</span>;

/** The same for a cover and for the page of a collection, where one that takes every card has the three marks. */
export const allOrSome = (games: readonly OneGame[]) => (games.length > 0 ? games : Game.options);

/** The colour of what has cards of one game only. More games together have the accent. */
export const colorOf = (games: readonly OneGame[]) => (games.length === 1 ? GAME_COLOR[games[0]!] : "var(--primary)");
