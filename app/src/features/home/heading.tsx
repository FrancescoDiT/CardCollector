"use client";
import { WordBone } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { PageHeader } from "@/components/app/panel.tsx";
import { useT } from "@/i18n/use-t.ts";
import type { Scope } from "@/lib/game.ts";

/** The title of the overview, or of one game. `binder` is null until the server has counted. */
export function Heading({ game, binder }: { game: Scope; binder: { copies: number; cards: number } | null }) {
  const t = useT("home");
  const words = useT("common");
  return (
    <PageHeader
      title={game ? <span className="flex items-center gap-3"><GameMark game={game} className="size-6" />{words(`game.${game}`)}</span> : t("title")}
      description={binder ? binder.copies > 0 && `${words("copies", { n: binder.copies })}, ${words("differentCards", { n: binder.cards })}` : <WordBone chars={26} />}
    />
  );
}
