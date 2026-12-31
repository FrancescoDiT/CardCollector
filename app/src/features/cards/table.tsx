"use client";
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { memo, type ReactNode } from "react";
import { Price } from "@/components/app/amount.tsx";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { LangTag } from "@/components/cards/card-tile.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FIRST_DIRECTION, type Sort } from "@/contracts/cards.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import type { ItemProps, Layout } from "./list-view.tsx";
import { useScreen } from "./screen.ts";

const CELL = "py-1.5";
/** The long texts are cut as much as it takes to leave the price and the value in sight, whatever is beside the table. */
const NAME = "w-1/4 max-w-44 min-w-36 @min-[60rem]:max-w-52 @6xl:max-w-72 @6xl:min-w-44";

export const TABLE: Layout = { Frame, Page: "tbody", Item: memo(Row), Bone: RowBone, Whole: ({ children }) => <TableRow><TableCell colSpan={11} className="px-4 whitespace-normal">{children}</TableCell></TableRow> };

function Frame({ children }: { children: ReactNode }) {
  const t = useT("cards");
  const { selection } = useScreen();
  const head = "text-xs text-muted-foreground";
  return (
    <Panel bodyClassName="p-0" className="@container overflow-hidden">
      <Table className="[&>tbody:last-child>tr:last-child]:border-0">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {selection.on && <TableHead className="w-10 pl-4"><span className="sr-only">{t("select.start")}</span></TableHead>}
            <TableHead className="w-12 pl-4"><span className="sr-only">{t("column.picture")}</span></TableHead>
            <SortHead by="name" />
            <SortHead by="number" />
            <TableHead className={head}>{t("column.lang")}</TableHead>
            <TableHead className={head}>{t("column.condition")}</TableHead>
            <TableHead className={head}>{t("column.version")}</TableHead>
            <SortHead by="quantity" label="copies" right />
            <TableHead className={cn(head, "text-right")}>{t("column.free")}</TableHead>
            <SortHead by="price" right />
            <SortHead by="value" right className="pr-4" />
          </TableRow>
        </TableHeader>
        {children}
      </Table>
    </Panel>
  );
}

/** A press on the column that gives the order turns it around. */
function SortHead({ by, label, right = false, className }: { by: Exclude<Sort, "added">; label?: "copies"; right?: boolean; className?: string }) {
  const t = useT("cards.column");
  const { list: { sort, direction }, change } = useScreen();
  const active = sort === by;
  const Icon = !active ? ChevronsUpDownIcon : direction === "desc" ? ArrowDownIcon : ArrowUpIcon;
  const press = () => change({ sort: by, direction: !active ? FIRST_DIRECTION[by] : direction === "desc" ? "asc" : "desc" });
  return (
    <TableHead aria-sort={active ? (direction === "desc" ? "descending" : "ascending") : undefined} className={cn(right && "text-right", className)}>
      <button
        type="button"
        onClick={press}
        className={cn(
          "-mx-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
          right && "flex-row-reverse",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {t(label ?? (by as Exclude<typeof by, "quantity">))}
        <Icon aria-hidden className={cn("size-3", !active && "opacity-50")} />
      </button>
    </TableHead>
  );
}

function Row({ card: { holdingId, printing, version, lang, condition, copies, free, price, value }, selecting, selected, off, onToggle }: ItemProps) {
  const t = useT("cards.select");
  const words = useT("common");
  const language = useLanguage();
  const { integer } = useFormat();
  const { game, name, set, rarity } = printing;
  const finish = versionWords(version, language);
  return (
    <TableRow data-state={selected ? "selected" : undefined} onClick={selecting && !off ? () => onToggle(holdingId) : undefined} className={cn(selecting && !off && "cursor-pointer")}>
      {selecting && (
        // The box answers by itself: the row must not turn it back.
        <TableCell className={cn(CELL, "pl-4")} onClick={(event) => event.stopPropagation()}>
          <Checkbox checked={selected} disabled={off} aria-label={t("one", { name: name.text })} onCheckedChange={() => onToggle(holdingId)} />
        </TableCell>
      )}
      <TableCell className={cn(CELL, "pl-4")}><CardArt card={printing} size="small" className="w-8" /></TableCell>
      <TableCell className={cn(CELL, NAME)}>
        {selecting ? <span className="block truncate font-medium"><Name of={name} /></span> : <CardLink card={printing} className="block truncate font-medium" />}
        <span className="collector-line flex items-center gap-1.5 text-xs">
          <GameMark game={game} className="size-3" />
          <span className="sr-only">{words(`game.${game}`)}</span>
          <span className="truncate">{[rarity?.name, name.lang !== language && language === "it" && words("nameMissing")].filter(Boolean).join(" · ")}</span>
        </span>
      </TableCell>
      <TableCell className={CELL}>
        <span className="block max-w-36 truncate text-xs @6xl:max-w-52" title={set.name.text}><Name of={set.name} /></span>
        <CodeLine card={printing} className="mt-0.5 flex-nowrap" />
      </TableCell>
      <TableCell className={cn(CELL, "collector-line text-xs")}><LangTag lang={lang} /></TableCell>
      <TableCell className={cn(CELL, "text-xs")}><abbr title={words(`condition.${condition}`)} className="no-underline">{condition}</abbr></TableCell>
      <TableCell title={finish} className={cn(CELL, "max-w-24 truncate text-xs @6xl:max-w-40")}>{finish}</TableCell>
      <TableCell className={cn(CELL, "text-right tabular-nums")}>{integer(copies)}</TableCell>
      <TableCell className={cn(CELL, "text-right tabular-nums", free === 0 && "text-muted-foreground")}>{integer(free)}</TableCell>
      <TableCell className={cn(CELL, "text-right")}><Price value={price} /></TableCell>
      <TableCell className={cn(CELL, "pr-4 text-right font-medium")}>
        {/* The column of the price already says that there is none. */}
        {value === null ? <span className="sr-only">{words("price.none")}</span> : <Price value={value} />}
      </TableCell>
    </TableRow>
  );
}

function RowBone({ i }: { i: number }) {
  const { selection } = useScreen();
  return (
    <TableRow aria-hidden className="hover:bg-transparent">
      {selection.on && <TableCell className={cn(CELL, "pl-4")}><Bone className="size-4" /></TableCell>}
      <TableCell className={cn(CELL, "pl-4")}><CardBone className="w-8" /></TableCell>
      <TableCell className={cn(CELL, NAME)}><Bone className="mb-2 h-3.5" style={{ width: widthOf(i) }} /><Bone className="h-3 w-16" /></TableCell>
      <TableCell className={CELL}><Bone className="mb-2 h-3 w-40" /><Bone className="h-3 w-16" /></TableCell>
      {["w-4", "w-5", "w-14"].map((width) => <TableCell key={width} className={CELL}><Bone className={cn("h-3", width)} /></TableCell>)}
      {["w-3", "w-3.5", "w-14", "w-15"].map((width, at) => <TableCell key={width} className={cn(CELL, at === 3 && "pr-4")}><Bone className={cn("ml-auto h-3", width)} /></TableCell>)}
    </TableRow>
  );
}
