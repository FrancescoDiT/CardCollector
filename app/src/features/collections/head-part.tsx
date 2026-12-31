"use client";
import { LayersIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { useGameChoice } from "@/components/app/game-switch.tsx";
import { PageHeader } from "@/components/app/panel.tsx";
import { Question } from "@/components/app/window.tsx";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useSender } from "@/lib/calls.ts";
import { useGame, withGame } from "@/lib/game.ts";
import { EditCollection } from "./edit-collection.tsx";
import { gamesOf } from "./limits.ts";
import { CoverSwatch } from "./marks.tsx";
import { OfferPanel } from "./offer-panel.tsx";
import { Overview, OverviewBones } from "./overview.tsx";
import { useScreen, type One } from "./screen.ts";

const HEAD = "flex flex-col gap-(--space-gap)";

/** What the collection is, its numbers, and the windows that change it. */
export function HeadPart({ collection }: { collection: One }) {
  const t = useT("collections.detail");
  const words = useT("common");
  const { setAdding } = useScreen();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { name, description, hue, fits } = collection;
  const button = (label: string, Icon: typeof PencilIcon, open: () => void) => (
    <Button variant="outline" aria-haspopup="dialog" onClick={open} title={label}><Icon /><span className="sr-only sm:not-sr-only">{label}</span></Button>
  );
  return (
    <div className={HEAD}>
      <PageHeader
        title={<span className="flex items-center gap-3"><CoverSwatch hue={hue} className="h-9 w-7" /><span className="min-w-0 wrap-anywhere">{name}</span></span>}
        // Without a description the line still takes its space, so the page does not move.
        description={description || "\u00A0"}
      >
        {fits && <Button aria-haspopup="dialog" onClick={() => setAdding(true)}><PlusIcon />{t("add")}</Button>}
        {button(words("action.edit"), PencilIcon, () => setEditing(true))}
        {button(words("action.delete"), Trash2Icon, () => setDeleting(true))}
      </PageHeader>
      {fits ? <><Overview collection={collection} /><OnlyGame collection={collection} /></> : <OtherGame collection={collection} />}
      <OfferPanel collection={collection} />
      <EditCollection open={editing} onOpenChange={setEditing} collection={collection} />
      <DeleteCollection open={deleting} onOpenChange={setDeleting} collection={collection} />
    </div>
  );
}

export const HeadBones = () => (
  <div className={HEAD}>
    <PageHeader title={<span className="flex items-center gap-3"><Bone className="h-9 w-7" /><WordBone chars={11} /></span>} description={<WordBone chars={26} />} />
    <OverviewBones />
  </div>
);

function AllGames({ main = false }: { main?: boolean }) {
  const t = useT("common.game");
  const { choose } = useGameChoice();
  return <Button variant={main ? "default" : "outline"} size={main ? "default" : "sm"} onClick={() => choose(null)}>{t("showAll")}</Button>;
}

/** With one game chosen the numbers are only a part of the collection. */
function OnlyGame({ collection: { copies, games, goal } }: { collection: One }) {
  const t = useT("collections.detail");
  const words = useT("common.game");
  const { integer } = useFormat();
  const game = useGame();
  const total = games.reduce((sum, one) => sum + one.copies, 0);
  const [places, all] = [goal?.progress.places ?? 0, goal?.whole.places ?? 0];
  if (!game || (total === copies && places === all)) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      {t(places < all ? "onlyGameSet" : "onlyGame", { game: words(game), n: integer(copies), total, places: integer(places), all: integer(all) })}
      <AllGames />
    </p>
  );
}

/** The chosen game is one that the collection cannot hold. */
function OtherGame({ collection: { takes } }: { collection: One }) {
  const t = useT("collections.detail");
  const words = useT("common.game");
  const game = useGame()!;
  return (
    <Empty className="min-h-[40vh] border">
      <EmptyHeader>
        <EmptyMedia variant="icon"><LayersIcon /></EmptyMedia>
        <EmptyTitle className="wrap-anywhere">{takes.kind === "customSet" ? t("otherGameSet", { set: takes.customSet.name, game: words(game) }) : t("otherGame", { game: words(gamesOf(takes)[0]!) })}</EmptyTitle>
        <EmptyDescription>{t("otherGameText", { game: words(game) })}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><AllGames main /></EmptyContent>
    </Empty>
  );
}

function DeleteCollection({ open, onOpenChange, collection: { collectionId, name, games } }: { open: boolean; onOpenChange: (open: boolean) => void; collection: One }) {
  const t = useT("collections.delete");
  const router = useRouter();
  const game = useGame();
  const send = useSender(useScreen().doors.onRemove);
  const remove = async () => {
    const answer = await send({ collectionId });
    // It is gone also when the answer of a first press was lost.
    if (!answer.ok && answer.error.code !== "notFound") return answer;
    router.replace(withGame("/collections", game));
    toast(t("done", { name, n: answer.ok ? answer.data.copies : 0 }));
    return { ok: true } as const;
  };
  return <Question open={open} onOpenChange={onOpenChange} title={t("title", { name })} text={t("text", { n: games.reduce((sum, { copies }) => sum + copies, 0) })} yes={t("yes")} onYes={remove} destructive />;
}
