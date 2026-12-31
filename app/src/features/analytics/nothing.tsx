"use client";
import { ChartNoAxesCombinedIcon, PlusIcon } from "lucide-react";
import { AppLink } from "@/components/app/app-link.tsx";
import { useGameChoice } from "@/components/app/game-switch.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";
import { Note } from "./note.tsx";

/** For who has no cards, or none of the chosen game (`others` when there are of other games). */
export function NoCards({ game, others }: { game: Scope; others: boolean }) {
  const t = useT("analytics.empty");
  const words = useT("common");
  const { choose } = useGameChoice();
  const ofGame = others ? game : null;
  return (
    <Empty data-nothing className="min-h-[50vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon">{ofGame ? <GameMark game={ofGame} /> : <ChartNoAxesCombinedIcon />}</EmptyMedia>
        <EmptyTitle>{ofGame ? t("gameTitle", { game: words(`game.${ofGame}`) }) : t("title")}</EmptyTitle>
        <EmptyDescription>{t(ofGame ? "gameText" : "text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center">
        <AppLink href="/cards/add" className={buttonVariants()}><PlusIcon />{words("action.add")}</AppLink>
        {ofGame && <Button variant="outline" onClick={() => choose(null)}>{words("game.showAll")}</Button>}
      </EmptyContent>
    </Empty>
  );
}

export const NoneInPeriod = () => <Note>{useT("analytics.period")("nothing")}</Note>;
export const NoneOnTheDay = () => <Note>{useT("analytics.owned")("none")}</Note>;
