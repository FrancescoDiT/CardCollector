"use client";
import { memo } from "react";
import { Price } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { LangTag } from "@/components/cards/card-tile.tsx";
import { Checkbox } from "@/components/ui/checkbox";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import type { ItemProps, Layout } from "./list-view.tsx";

const ROW = "flex items-center gap-3 px-3 py-2";

/** The table of a phone. */
export const SHORT_LIST: Layout = {
  Frame: ({ children }) => <Panel bodyClassName="divide-y p-0" className="overflow-hidden">{children}</Panel>,
  Page: "ul",
  pageClass: "divide-y",
  Item: memo(Row),
  Bone: ({ i }) => (
    <li aria-hidden className={ROW}>
      <CardBone className="w-9 shrink-0" />
      <span className="flex flex-1 flex-col gap-2"><Bone className="h-3.5" style={{ width: widthOf(i) }} /><Bone className="h-3 w-24" /></span>
      <span className="flex flex-col items-end gap-2"><Bone className="h-3.5 w-14" /><Bone className="h-3 w-10" /></span>
    </li>
  ),
  Whole: ({ children }) => <li className={ROW}>{children}</li>,
};

function Row({ card: { holdingId, printing, lang, copies, price }, selecting, selected, off, onToggle }: ItemProps) {
  const t = useT("cards.select");
  const words = useT("common");
  const content = (
    <>
      <CardArt card={printing} size="small" className="w-9 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium"><Name of={printing.name} /></span>
        <span className="collector-line flex items-center gap-1.5 text-xs">
          <GameMark game={printing.game} className="size-3" />
          <span className="truncate">{printing.code}</span>
          <LangTag lang={lang} />
        </span>
      </span>
      <span className="shrink-0 text-right">
        <Price value={price} className="block text-sm" />
        <span className="block text-xs text-muted-foreground">{words("copies", { n: copies })}</span>
      </span>
    </>
  );
  return (
    <li>
      {selecting ? (
        <label className={cn(ROW, !off && "cursor-pointer", selected && "bg-muted")}>
          <Checkbox checked={selected} disabled={off} aria-label={t("one", { name: printing.name.text })} onCheckedChange={() => onToggle(holdingId)} />
          {content}
        </label>
      ) : (
        <AppLink prefetch={false} href={`/cards/${printing.printingId}`} className={cn(ROW, "outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset")}>{content}</AppLink>
      )}
    </li>
  );
}
