"use client";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { useDayOf } from "@/components/app/moment.tsx";
import { PageHeader, Panel } from "@/components/app/panel.tsx";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { OutputOf } from "@/contracts/core.ts";
import type { create as createCollection } from "@/contracts/collections.ts";
import type { one, remove } from "@/contracts/custom-sets.ts";
import { colorOf } from "@/features/collections/index.ts";
import { CustomSetWindow, sayOfSet, type SetDoors } from "@/features/custom-sets/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender, type Action } from "@/lib/calls.ts";
import { useGame, withGame } from "@/lib/game.ts";
import { Completing } from "./completing.tsx";
import { CompletionStats, CompletionStatsBones } from "./completion.tsx";

export type CustomSet = OutputOf<typeof one>;
export type CustomDoors = { setDoors: SetDoors; onRemove: Action<typeof remove>; onCreateCollection: Action<typeof createCollection> };

const PANELS = "grid gap-(--space-gap) 2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]";
const FACTS = "flex flex-wrap gap-x-8 gap-y-3 text-sm";

/** What a custom set is, how much of it is owned, and the collections that complete it. */
export function CustomSetHead({ set, doors }: { set: CustomSet; doors: CustomDoors }) {
  const t = useT("customSets.page");
  const completion = useT("sets.completion");
  const { games, cards, owned, value, cost } = set;
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <Header set={set} doors={doors} />
      <div className={PANELS}>
        <Panel title={completion("title")} description={t("allGames")}>
          <CompletionStats progress={{ have: owned, places: cards, unknown: 0 }} value={value} cost={cost} counted="card" color={colorOf(games)} complete={t("complete")} />
        </Panel>
        <Completing set={set} onCreate={doors.onCreateCollection} setDoors={doors.setDoors} />
      </div>
    </div>
  );
}

function Header({ set: { customSetId, name, description, games, cards, createdAt }, doors: { setDoors, onRemove } }: { set: CustomSet; doors: CustomDoors }) {
  const t = useT("customSets");
  const fact = useT("sets.fact");
  const words = useT("common");
  const { integer, dayLong } = useFormat();
  const dayOf = useDayOf();
  const router = useRouter();
  const game = useGame();
  const send = useSender(onRemove);
  const [editing, setEditing] = useState(false);
  const [remove, off] = useOnce(async () => {
    const answer = await send({ customSetId });
    if (!answer.ok) return sayRefused(answer.error);
    router.replace(withGame("/sets", game));
    const { collections } = answer.data;
    sayOfSet(customSetId, t("page.deleted", { n: collections.length, name, collection: collections[0] ?? "" }), answer.changeId!);
  });
  const facts: [string, ReactNode][] = [
    [t("page.games", { n: games.length }), <span key="games" className="flex flex-wrap items-center gap-x-3 gap-y-1">{games.map((one) => <span key={one} className="flex items-center gap-1.5"><GameMark game={one} className="size-3.5" />{words(`game.${one}`)}</span>)}</span>],
    [fact("cards"), integer(cards)],
    [t("page.created"), <time key="created" dateTime={createdAt}>{dayLong(dayOf(createdAt))}</time>],
  ];
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="min-w-0 wrap-anywhere">{name}</span><Badge variant="secondary" className="tracking-normal">{t("kind")}</Badge></span>}
        description={description}
      >
        <Button variant="outline" aria-haspopup="dialog" title={t("window.edit")} onClick={() => setEditing(true)}><PencilIcon /><span className="sr-only sm:not-sr-only">{words("action.edit")}</span></Button>
        <Button variant="outline" title={t("page.delete")} aria-disabled={off || undefined} onClick={() => void remove()}><Trash2Icon /><span className="sr-only sm:not-sr-only">{words("action.delete")}</span></Button>
      </PageHeader>
      <dl className={FACTS}>
        {facts.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-medium">{value}</dd></div>)}
      </dl>
      <CustomSetWindow open={editing} onOpenChange={setEditing} from={{ kind: "customSet", customSetId }} doors={setDoors} />
    </>
  );
}

export function CustomHeadBones() {
  const t = useT("customSets.page");
  const sets = useT("sets");
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <PageHeader title={<WordBone chars={16} />} description={<WordBone chars={24} />}><Bone className="h-8 w-24" /><Bone className="h-8 w-24" /></PageHeader>
      <dl aria-hidden className={FACTS}>
        {([[t("games", { n: 2 }), 16], [sets("fact.cards"), 3], [t("created"), 12]] as const).map(([label, chars]) => (
          <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5"><WordBone chars={chars} /></dd></div>
        ))}
      </dl>
      <div className={PANELS}>
        <Panel title={sets("completion.title")} description={t("allGames")}><CompletionStatsBones /></Panel>
        <Panel title={t("completing")}><Bone className="h-8" /></Panel>
      </div>
    </div>
  );
}
