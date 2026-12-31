"use client";
import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { Failed } from "@/components/app/later.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { Meter } from "@/components/charts/bars.tsx";
import { Button } from "@/components/ui/button";
import type { OutputOf } from "@/contracts/core.ts";
import { list } from "@/contracts/custom-sets.ts";
import { colorOf, GameMarks } from "@/features/collections/index.ts";
import { CustomSetWindow, sayOfSet, type MadeSet, type SetDoors } from "@/features/custom-sets/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { withGame } from "@/lib/game.ts";
import type { Drawn } from "@/lib/live.tsx";
import { useLiveBlock } from "./live-block.ts";
import { useScreen } from "./sets-screen.tsx";

/** Shown at once. The others open with a button, or the releases would start too far down. */
const FIRST = 6;
const TILES = "grid gap-3 @xl:grid-cols-2 @5xl:grid-cols-3";
const TILE = "relative flex min-w-0 items-center gap-4 rounded-lg border p-3";

/** The sets that the person has made. It follows the filters of the page, and goes away when they leave nothing of it. */
export function CustomSetsPanel({ drawn, setDoors }: { drawn: Drawn<typeof list>; setDoors: SetDoors }) {
  const t = useT("customSets");
  const words = useT("common.game");
  const { integer } = useFormat();
  const router = useRouter();
  const { game, filters: { search, ownedOnly } } = useScreen();
  const { data, old, error, again } = useLiveBlock(list, { game, search, ownedOnly }, drawn);
  const { customSets, all } = data ?? drawn.data;
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  const made = ({ customSetId, name }: MadeSet, changeId: string) => {
    const page = `/sets/custom/${customSetId}`;
    router.push(withGame(page, game));
    sayOfSet(customSetId, t("created", { name }), changeId, () => { if (location.pathname === page) router.replace(withGame("/sets", game)); });
  };
  if (customSets.length === 0 && (search || ownedOnly) && !error) return null;
  return (
    <Panel
      title={t("title")}
      description={t("hint")}
      action={<Button variant="outline" size="sm" aria-haspopup="dialog" onClick={() => setMaking(true)}><PlusIcon />{t("new")}</Button>}
      bodyClassName="@container"
    >
      {error && <Failed code={error.code} again={again} />}
      <div data-old={old || undefined} className="later">
        {customSets.length === 0 ? (
          <p className="text-sm text-muted-foreground">{all > 0 && game ? t("noneOfGame", { game: words(game) }) : t("none")}</p>
        ) : (
          <ul className={TILES}>{(open ? customSets : customSets.slice(0, FIRST)).map((set) => <Tile key={set.customSetId} set={set} />)}</ul>
        )}
        {customSets.length > FIRST && (
          <Button variant="outline" size="sm" className="mt-4 w-full" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("less") : t("all", { n: integer(customSets.length) })}</Button>
        )}
      </div>
      <CustomSetWindow open={making} onOpenChange={setMaking} from={{ kind: "nothing" }} doors={setDoors} onCreated={made} />
    </Panel>
  );
}

function Tile({ set: { customSetId, name, games, cards, owned, top } }: { set: OutputOf<typeof list>["customSets"][number] }) {
  const t = useT("customSets");
  const words = useT("common.game");
  const { integer, list: together } = useFormat();
  return (
    <li className={`${TILE} hover:bg-muted/60`}>
      <Pictures>{top.map((card) => <CardArt key={card.printingId} card={card} size="small" />)}</Pictures>
      <div className="min-w-0 flex-1">
        <AppLink
          prefetch={false}
          href={`/sets/custom/${customSetId}`}
          title={name}
          className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
        >
          {name}
        </AppLink>
        <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
          <GameMarks games={games} className="size-3.5" />
          <span className="sr-only">{together(games.map((game) => words(game)))}</span>
          {t("progress", { have: integer(owned), total: integer(cards) })}
        </p>
        <Meter className="mt-2" ratio={owned / Math.max(1, cards)} color={colorOf(games)} label={t("progressOf", { name })} />
      </div>
    </li>
  );
}

/** Up to three cards, each one half under the one before it. */
const Pictures = ({ children }: { children: readonly ReactNode[] }) => (
  <span aria-hidden className="flex w-24 shrink-0 *:w-12 *:shrink-0 *:not-first:-ml-6 *:nth-1:z-2 *:nth-2:z-1">
    {children.map((picture, i) => <span key={i} className="relative">{picture}</span>)}
  </span>
);

/** Nobody knows yet how many there are: one row of them. */
export function CustomSetsBones() {
  const t = useT("customSets");
  return (
    <Panel title={t("title")} description={t("hint")} action={<Bone className="h-7 w-44 max-w-full" />} bodyClassName="@container">
      <ul aria-hidden className={TILES}>
        {[0, 1].map((i) => (
          <li key={i} className={TILE}>
            <Pictures>{[0, 1, 2].map((card) => <CardBone key={card} />)}</Pictures>
            <div className="min-w-0 flex-1">
              <p className="flex h-5 items-center"><Bone className="h-3.5" style={{ width: widthOf(i) }} /></p>
              <p className="mt-0.5 flex h-4 items-center"><Bone className="h-3 w-24" /></p>
              <Bone className="mt-2 h-1.5 rounded-full" />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
