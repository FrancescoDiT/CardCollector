"use client";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { Game } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { useGame, type Scope } from "@/lib/game.ts";
import { cn } from "@/lib/utils.ts";
import { GameMark } from "./marks.tsx";
import { moveRadio, Segmented } from "./segmented.tsx";

const SCOPES: readonly Scope[] = [null, ...Game.options];

/** The chosen game, and how to choose another. The choice is marked at the press, and each block of the page follows when it is ready. */
export function useGameChoice() {
  const router = useRouter();
  const path = usePathname();
  const [game, show] = useOptimistic(useGame());
  const choose = (next: Scope) =>
    startTransition(() => {
      show(next);
      const words = new URLSearchParams(location.search); // the address of now: a search that was just typed is written in it at the same press
      words.delete("page"); // the fifth page of one game is not the fifth of another
      if (next) words.set("game", next);
      else words.delete("game");
      router.push(words.size > 0 ? `${path}?${words}` : path, { scroll: false });
    });
  return { game, choose };
}

/** In one row, for the header. With `short` a narrow screen shows only the marks. */
export function GameSwitch({ short = false, className }: { short?: boolean; className?: string }) {
  const t = useT("common.game");
  const { game, choose } = useGameChoice();
  return (
    <Segmented
      label={useT("shell")("game")}
      value={game}
      onChange={choose}
      className={className}
      options={SCOPES.map((value) => ({
        value,
        title: value ? t(value) : undefined,
        label: value ? <><GameMark game={value} className="size-3.5" /><span className={cn(short && "sr-only lg:not-sr-only")}>{t(value)}</span></> : t("all"),
      }))}
    />
  );
}

/** One under the other, for the sidebar. Where it is narrow there are only the marks. */
export function GameList() {
  const t = useT("common.game");
  const { game, choose } = useGameChoice();
  return (
    <div role="radiogroup" aria-label={useT("shell")("game")} onKeyDown={moveRadio} className="flex flex-col gap-0.5">
      {SCOPES.map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={game === value}
          tabIndex={game === value ? 0 : -1}
          title={t(value ?? "all")}
          onClick={() => choose(value)}
          className={cn(
            "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-sidebar-foreground/75 transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-xl:justify-center max-xl:px-0",
            game === value && "bg-sidebar-accent font-medium text-sidebar-foreground",
          )}
        >
          {value ? <GameMark game={value} /> : <AllMark />}
          <span className="max-xl:sr-only">{t(value ?? "all")}</span>
        </button>
      ))}
    </div>
  );
}

const AllMark = () => (
  <span aria-hidden className="grid size-4 grid-cols-2 gap-0.5">
    {["opacity-80", "opacity-50", "opacity-50", "opacity-80"].map((shade, i) => <i key={i} className={cn("rounded-[2px] bg-current", shade)} />)}
  </span>
);
