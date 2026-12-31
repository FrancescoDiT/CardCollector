"use client";
import type { ReactNode } from "react";
import { GameMark } from "@/components/app/marks.tsx";
import { PageHeader } from "@/components/app/panel.tsx";
import { useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";
import { LastDays } from "./period-control.tsx";

/** The title and the period. `dates` needs the first answer. Without cards there is no period to choose: what says it has `data-nothing`. */
export function Heading({ game, dates }: { game: Scope; dates: ReactNode }) {
  const t = useT("analytics");
  const words = useT("common.game");
  return (
    <div className="[main:has([data-nothing])_&_.period]:hidden">
      <PageHeader title={game ? <span className="flex items-center gap-3"><GameMark game={game} className="size-6" />{t("titleOf", { game: words(game) })}</span> : t("title")}>
        <div className="period flex min-w-0 flex-wrap items-center gap-2"><LastDays />{dates}</div>
      </PageHeader>
    </div>
  );
}
