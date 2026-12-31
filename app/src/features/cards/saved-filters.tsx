"use client";
import { BookmarkCheckIcon, BookmarkIcon, BookmarkPlusIcon, EllipsisIcon, PencilIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Bone } from "@/components/app/bones.tsx";
import { Later } from "@/components/app/later.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { activeFilters, MAX_SAVED, sameFilters, savedFilters, type Filters } from "@/contracts/cards.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useSentence, useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { sayGone } from "./cards-screen.tsx";
import { NO_FILTERS } from "./no-cards.tsx";
import { NameWindow } from "./name-window.tsx";
import { useScreen, type Saved } from "./screen.ts";

export type SavedFilter = OutputOf<typeof savedFilters>["savedFilters"][number];

// On a phone the row scrolls to the side, up to the edges of the screen. It is positioned, or the hidden texts inside would make the page wider.
const ROW = "relative flex items-center gap-1.5 outline-none max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:py-1 max-md:[scrollbar-width:none] md:flex-wrap";

/** The block of the row below. The names keep its place until the cards of each filter are counted. */
export function SavedBlock({ names, block }: { names: readonly string[]; block: Promise<ReactNode> }) {
  const using = activeFilters(useScreen().list.filters).length > 0;
  const shapes = names.length === 0 && using ? [""] : names; // the button that saves the filters in use
  return (
    <Later
      block={block}
      fallback={<div className={ROW}>{shapes.map((name, i) => <Bone key={i} className="h-7 shrink-0" style={{ width: `calc(min(13rem, ${name.length}ch) + 6rem)` }} />)}</div>}
      className={cn("empty:hidden", shapes.length === 0 && "has-[>.waiting]:hidden")}
    />
  );
}

/** One button for each saved filter, and the one that saves the filters in use. */
export function SavedFilters({ drawn }: { drawn: Saved }) {
  const t = useT("cards.saved");
  const { list: { game, filters: typed } } = useScreen();
  const sentence = useSentence();
  const { data } = useLive(savedFilters, { game }, drawn);
  // The window keeps its words while it closes.
  const [naming, setNaming] = useState<{ open: boolean; saved: SavedFilter | null }>({ open: false, saved: null });
  const row = useRef<HTMLDivElement>(null);
  const filters = { ...typed, query: typed.query.trim() };
  const using = activeFilters(filters).length > 0;
  const saved = data?.savedFilters ?? [];
  if (!data || (saved.length === 0 && !using)) return null;
  const known = saved.some((one) => sameFilters(one.filters, filters));
  const full = saved.length >= MAX_SAVED ? sentence({ code: "tooManySaved", details: {} }) : undefined;
  return (
    <div ref={row} tabIndex={-1} className={ROW}>
      {saved.length > 0 && (
        <ul aria-label={t("title")} className="contents">
          {saved.map((one) => <OneFilter key={one.savedFilterId} saved={one} filters={filters} using={using} onRename={() => setNaming({ open: true, saved: one })} gone={() => row.current?.focus()} />)}
        </ul>
      )}
      {using && !known && (
        <Button
          variant="ghost"
          size="sm"
          className="max-md:order-first"
          aria-disabled={full ? true : undefined}
          title={full}
          onClick={() => (full ? sayRefused({ code: "tooManySaved", details: {} }) : setNaming({ open: true, saved: null }))}
        >
          <BookmarkPlusIcon />
          {t("save")}
        </Button>
      )}
      <NameWindow open={naming.open} onOpenChange={(open) => setNaming((now) => ({ ...now, open }))} saved={naming.saved} filters={filters} all={data} />
    </div>
  );
}

function OneFilter({ saved: { savedFilterId, name, filters: own, gone, cards }, filters, using, onRename, gone: toRow }: {
  saved: SavedFilter;
  filters: Filters;
  using: boolean;
  onRename: () => void;
  gone: () => void;
}) {
  const t = useT("cards.saved");
  const words = useT("common.action");
  const tGone = useT("cards.gone");
  const { integer } = useFormat();
  const { filter, doors: { onChange, onRemove } } = useScreen();
  const sendChange = useSender(onChange);
  const sendRemove = useSender(onRemove);
  const [change, changing] = useOnce(async () => {
    const answer = await sendChange({ savedFilterId, filters });
    if (answer.ok) sayWithUndo(t("changed", { name }), answer.changeId!);
    else sayRefused(answer.error);
    return answer;
  });
  const [remove, removing] = useOnce(async () => {
    const answer = await sendRemove({ savedFilterId });
    if (!answer.ok) sayRefused(answer.error);
    else {
      sayWithUndo(t("removed", { name }), answer.changeId!);
      toRow();
    }
    return answer;
  });
  const empty = activeFilters(own).length === 0;
  const active = using && sameFilters(own, filters);
  const press = () => {
    filter(() => (active ? NO_FILTERS : own));
    if (!active) sayGone(gone, tGone);
  };
  const edge = active && "border-primary/60 dark:border-primary/60";
  const menu = t("menu", { name });
  return (
    <li className="shrink-0">
      <ButtonGroup>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={active}
          disabled={empty}
          title={empty ? t("gone") : undefined}
          onClick={press}
          className={cn("bg-card dark:bg-card", active && "bg-[color-mix(in_oklab,var(--card),var(--primary)_18%)]! dark:hover:bg-muted", edge)}
        >
          {active ? <BookmarkCheckIcon className="text-primary" /> : <BookmarkIcon className="text-muted-foreground" />}
          <span className="max-w-52 truncate">{name}</span>
          {!empty && <><span aria-hidden className="text-xs font-normal text-muted-foreground tabular-nums">{integer(cards)}</span><span className="sr-only">{t("gives", { n: cards })}</span></>}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" aria-label={menu} title={menu} className={cn("bg-card text-muted-foreground dark:bg-card", edge)} />}><EllipsisIcon /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuItem onClick={onRename}><PencilIcon />{t("rename")}</DropdownMenuItem>
            <DropdownMenuItem disabled={!using || active || changing} onClick={() => void change()}><RefreshCwIcon />{t("change")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" disabled={removing} onClick={() => void remove()}><Trash2Icon />{words("delete")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>
    </li>
  );
}
