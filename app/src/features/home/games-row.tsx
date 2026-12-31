"use client";
import type { ReactNode } from "react";
import { TotalAmount } from "@/components/app/amount.tsx";
import { Bone, CardBone, WordBone } from "@/components/app/bones.tsx";
import { useGameChoice } from "@/components/app/game-switch.tsx";
import { GAME_COLOR, GameMark } from "@/components/app/marks.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { Sparkline } from "@/components/charts/sparkline.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { games } from "@/contracts/overview.ts";
import { Game } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

type OneGame = OutputOf<typeof games>["games"][number];

/** One tile for each game, which chooses it. The tiles work at once: only the numbers, the small line and the picture wait. */
export function GamesRow({ games }: { games?: readonly OneGame[] }) {
  const t = useT("home");
  return (
    <section aria-label={t("games")} className="grid gap-(--space-gap) md:grid-cols-3">
      {Game.options.map((game) => <GameTile key={game} game={game} of={games?.find((one) => one.game === game)} />)}
    </section>
  );
}

function GameTile({ game, of }: { game: OneGame["game"]; of?: OneGame }) {
  const words = useT("common");
  const { choose } = useGameChoice();
  const part = (known: (one: OneGame) => ReactNode, bone: ReactNode) => (of ? known(of) : bone);
  return (
    <button
      type="button"
      onClick={() => choose(game)}
      className="group relative flex min-w-0 overflow-hidden rounded-xl border bg-card p-(--space-pad) text-left outline-none hover:border-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2 text-sm font-semibold whitespace-nowrap"><GameMark game={game} />{words(`game.${game}`)}</span>
        <span className="mt-3 text-2xl font-semibold">
          {part(({ value }) => <TotalAmount total={value} as="round" className={cn(value.priced === 0 && value.unpriced > 0 && "text-base font-normal whitespace-nowrap")} />, <WordBone chars={6} />)}
        </span>
        <span className="text-xs text-muted-foreground">{part(({ copies }) => words("copies", { n: copies }), <WordBone chars={8} />)}</span>
        <span className="mt-auto block max-w-40 pt-4">
          {part(({ line }) => <Sparkline values={line} color={GAME_COLOR[game]} />, <Bone className="mt-4 h-4" />)}
        </span>
      </span>
      {/* The card worth most, half out of the tile. */}
      {(!of || of.top) && (
        <span aria-hidden className="ml-3 w-24 shrink-0 md:w-16 lg:w-24">
          {of?.top ? (
            <CardArt card={of.top.printing} className="translate-x-2 translate-y-3 rotate-6 shadow-lg transition-transform duration-300 group-hover:translate-y-0 group-hover:rotate-3 motion-reduce:transition-none" />
          ) : <CardBone className="translate-x-2 translate-y-3 rotate-6" />}
        </span>
      )}
    </button>
  );
}
