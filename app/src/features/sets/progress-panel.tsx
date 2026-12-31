"use client";
import { PlusIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { EstimateTag, TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone, widthOf } from "@/components/app/bones.tsx";
import { GAME_COLOR, GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { MorePages, NextPages } from "@/components/app/next-pages.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Meter } from "@/components/charts/bars.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import type { OutputOf } from "@/contracts/core.ts";
import { progress } from "@/contracts/sets.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Drawn } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { WHOLE_ROW } from "./release-row.tsx";
import { shareOf } from "./share.ts";

type Answer = OutputOf<typeof progress>;

/** On a phone only the first rows are open, or the releases would start too far down. */
const PHONE_ROWS = 3;
const LIST = "-my-2.5 divide-y";

function Frame({ hint = true, action, children }: { hint?: boolean; action?: ReactNode; children: ReactNode }) {
  const t = useT("sets.progress");
  return <Panel title={t("title")} description={hint && t("hint")} action={action} className="[scrollbar-width:thin] lg:max-h-[calc(100svh-7rem)] lg:overflow-y-auto">{children}</Panel>;
}

/** The sets with an owned card, the most complete first, and what their copies are worth. */
export function ProgressPanel({ drawn: { input, data } }: { drawn: Drawn<typeof progress> }) {
  const t = useT("sets.progress");
  const words = useT("common");
  const { integer } = useFormat();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(1);
  const { items, total, unpriced } = data;
  if (total === 0) {
    return (
      <Frame hint={false}>
        <div className="flex flex-col items-start gap-4">
          <p className="text-sm text-muted-foreground">{input.game ? t("emptyOf", { game: words(`game.${input.game}`) }) : t("empty")}</p>
          <AppLink href="/cards/add" className={cn(buttonVariants())}><PlusIcon />{words("action.add")}</AppLink>
        </div>
      </Frame>
    );
  }
  const rows = ({ items, page }: Answer) => items.map((set, i) => <Row key={set.setId} set={set} className={cn((page - 1) * PAGE_SIZE + i >= PHONE_ROWS && !all && "max-lg:hidden")} />);
  return (
    <Frame action={items.some(({ value }) => value.priced > 0) && <EstimateTag className="shrink-0" />}>
      <ul className={LIST}>
        {rows(data)}
        <NextPages contract={progress} input={input} open={open} bones={<Bones rows={3} />}>{rows}</NextPages>
      </ul>
      <div className={cn(!all && "max-lg:hidden")}><MorePages total={total} open={open} onMore={() => setOpen(open + 1)} /></div>
      {total > PHONE_ROWS && <Button variant="outline" size="sm" className="mt-5 w-full lg:hidden" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t("less") : t("all", { n: integer(total) })}</Button>}
      {unpriced > 0 && <p className="mt-5 text-xs text-muted-foreground">{words("price.leftOut", { n: unpriced })}</p>}
    </Frame>
  );
}

function Row({ set: { setId, game, name, progress, value }, className }: { set: Answer["items"][number]; className?: string }) {
  const t = useT("sets.progress");
  const { integer, share } = useFormat();
  const ratio = shareOf(progress);
  return (
    <li className={cn("relative py-2.5", className)}>
      <p className="flex items-center gap-2 text-sm">
        <GameMark game={game} className="size-3.5" />
        <AppLink prefetch={false} href={`/sets/${setId}`} title={name.text} className={cn("min-w-0 flex-1 truncate font-medium", WHOLE_ROW)}><Name of={name} /></AppLink>
        <TotalAmount total={value} className="relative z-10 shrink-0" />
      </p>
      <div className="collector-line mt-1.5 flex items-center gap-3 text-xs">
        <Meter ratio={ratio} color={GAME_COLOR[game]} label={name.text} className="flex-1" />
        <span>{t("of", { have: integer(progress.have), places: integer(progress.places) })}</span>
        <span className="w-8 text-right">{share(ratio)}</span>
      </div>
    </li>
  );
}

const Bones = ({ rows }: { rows: number }) => Array.from({ length: rows }, (_, i) => (
  <li key={i} aria-hidden className={cn("py-2.5", i >= PHONE_ROWS && "max-lg:hidden")}>
    <p className="flex h-5 items-center justify-between gap-6"><Bone className="h-3.5" style={{ width: `calc(${widthOf(i)} * 0.6)` }} /><Bone className="h-3.5 w-16 shrink-0" /></p>
    <p className="mt-1.5 flex h-4 items-center gap-3"><Bone className="h-1.5 flex-1" /><Bone className="h-3 w-24 shrink-0" /></p>
  </li>
));

export function ProgressBones() {
  const t = useT("sets.progress");
  return (
    <Frame action={<Bone className="h-5 w-12 shrink-0 rounded-full" />}>
      <ul className={LIST}><Bones rows={9} /></ul>
      <p aria-hidden className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-5 w-full lg:hidden")}><WordBone chars={t("all", { n: "10" }).length} /></p>
    </Frame>
  );
}
