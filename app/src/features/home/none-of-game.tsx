"use client";
import { PlusIcon } from "lucide-react";
import { AppLink } from "@/components/app/app-link.tsx";
import { useGameChoice } from "@/components/app/game-switch.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";

/** Only the chosen game is empty. */
export function NoneOfGame({ game }: { game: NonNullable<Scope> }) {
  const t = useT("home.noneOfGame");
  const words = useT("common");
  const { choose } = useGameChoice();
  return (
    <Empty className="min-h-[45vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon"><GameMark game={game} /></EmptyMedia>
        <EmptyTitle>{t("title", { game: words(`game.${game}`) })}</EmptyTitle>
        <EmptyDescription>{t("text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center">
        <AppLink href="/cards/add" className={buttonVariants()}><PlusIcon />{words("action.add")}</AppLink>
        <Button variant="outline" onClick={() => choose(null)}>{words("game.showAll")}</Button>
      </EmptyContent>
    </Empty>
  );
}
