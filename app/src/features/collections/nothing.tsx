"use client";
import { LayersIcon } from "lucide-react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/i18n/use-t.ts";
import { useScreen, type One } from "./screen.ts";

/** The search finds no card and no place. */
export function NothingFound() {
  const t = useT("collections.search");
  const words = useT("common.action");
  const { asked, change } = useScreen();
  return (
    <Empty className="min-h-64 border">
      <EmptyHeader>
        <EmptyTitle>{t("none")}</EmptyTitle>
        <EmptyDescription className="wrap-anywhere">{t("noneText", { query: asked.search })}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><Button variant="outline" onClick={() => change({ search: "" })}>{words("clearSearch")}</Button></EmptyContent>
    </Empty>
  );
}

/** No card inside, or none of the chosen game. */
export function EmptyCollection({ collection: { free, games } }: { collection: One }) {
  const t = useT("collections.detail");
  const words = useT("common");
  const { asked: { game }, setAdding } = useScreen();
  return (
    <Empty className="min-h-[40vh] border">
      <EmptyHeader>
        <EmptyMedia variant="icon"><LayersIcon /></EmptyMedia>
        <EmptyTitle>{game && games.some(({ copies }) => copies > 0) ? t("emptyOfGame", { game: words(`game.${game}`) }) : t("empty")}</EmptyTitle>
        <EmptyDescription>{t("emptyText", { n: free })}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {free > 0
          ? <Button aria-haspopup="dialog" onClick={() => setAdding(true)}>{t("add")}</Button>
          : <AppLink href="/cards/add" className={buttonVariants()}>{words("action.add")}</AppLink>}
      </EmptyContent>
    </Empty>
  );
}
