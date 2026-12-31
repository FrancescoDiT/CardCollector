"use client";
import { useSearchParams } from "next/navigation";
import { createContext, use, useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { WordsBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import { SearchField } from "@/components/app/search-field.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { Switch } from "@/components/ui/switch";
import type { OutputOf } from "@/contracts/core.ts";
import type { counts } from "@/contracts/sets.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { changeAddress } from "@/lib/address-choice.ts";
import { useGame, type Scope } from "@/lib/game.ts";
import { cn } from "@/lib/utils.ts";
import { CalendarButton, type CalendarDoors } from "./calendar-window.tsx";
import { filtersIn, pagesIn, type Filters, type PartName } from "./choices.ts";
import { useTypedSearch } from "./use-typed-search.ts";

type Counts = OutputOf<typeof counts>;
/** The words of the address that a filter changes. Null takes one away. */
type Change = { [Word in "part" | "owned" | "search"]?: string | null };
type Screen = {
  game: Scope;
  /** What is asked: the filters, with the words of the search after a pause. */
  filters: Filters;
  pages: Record<PartName, number>;
  more: (part: PartName) => void;
  clear: () => void;
  tell: (counts: Counts) => void;
};
const Around = createContext<Screen | null>(null);
export const useScreen = () => use(Around)!;

/** The page of the sets. `progress` and `children`, the releases, are blocks of the server. */
export function SetsScreen({ progress, calendarDoors, children }: { progress: ReactNode; calendarDoors: CalendarDoors; children: ReactNode }) {
  const t = useT("sets");
  const { integer } = useFormat();
  const { settings: { nav } } = useFrame();
  const game = useGame();
  const words = Object.fromEntries(useSearchParams());
  const chosen = filtersIn(words);
  const { typed, type, search } = useTypedSearch();
  const pages = pagesIn(search === chosen.search ? words : {}); // the ones of the address are of the search before
  const [counted, setCounted] = useState<Counts | null>(null);
  const tell = useCallback((next: Counts) => setCounted(next), []);
  const filter = (some: Change) => changeAddress({ ...some, page: null, soon: null });
  const clear = () => { type(""); filter({ part: null, owned: null, search: null }); };
  const more = (part: PartName) => changeAddress({ [part === "released" ? "page" : "soon"]: String(pages[part] + 1) });
  return (
    <Around value={{ game, filters: { ...chosen, search }, pages, more, clear, tell }}>
      <Page>
        <PageHeader
          title={<span className="flex items-center gap-3">{game && <GameMark game={game} className="size-6" />}{t("title")}</span>}
          description={counted ? t("summary", { coming: integer(counted.coming), released: integer(counted.released) }) : <WordsBone text={t("summary", { coming: "10", released: "1000" })} />}
        >
          <CalendarButton doors={calendarDoors} />
        </PageHeader>
        <div className="grid items-start gap-(--space-gap) lg:grid-cols-[20rem_minmax(0,1fr)]">
          <div className={cn("min-w-0 lg:sticky", nav === "top" ? "lg:top-28" : "lg:top-20")}>{progress}</div>
          <div className="flex min-w-0 flex-col gap-(--space-gap)">
            <FilterBar chosen={chosen} typed={typed} onType={type} onFilter={filter} />
            {children}
          </div>
        </div>
        <PricesNote />
      </Page>
    </Around>
  );
}

function FilterBar({ chosen: { part, ownedOnly }, typed, onType, onFilter }: {
  chosen: Filters;
  typed: string;
  onType: (text: string) => void;
  onFilter: (some: Change) => void;
}) {
  const t = useT("sets");
  const id = useId();
  return (
    <div role="search" aria-label={t("filters")} className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <SearchField value={typed} onChange={onType} label={t("search")} className="min-w-52 flex-1 basis-52 bg-card dark:bg-card" />
      <Segmented
        label={t("part.label")}
        value={part}
        onChange={(next) => onFilter({ part: next === "all" ? null : next })}
        options={(["all", "coming", "released"] as const).map((value) => ({ value, label: t(`part.${value}`) }))}
      />
      <label id={id} className="flex h-8 items-center gap-2 text-sm"><Switch aria-labelledby={id} checked={ownedOnly} onCheckedChange={(on) => onFilter({ owned: on ? "1" : null })} />{t("ownedOnly")}</label>
    </div>
  );
}

/** The numbers under the title come with the block of the releases. */
export function useTellCounts(counts: Counts) {
  const { tell } = useScreen();
  useEffect(() => tell(counts), [counts, tell]);
}
