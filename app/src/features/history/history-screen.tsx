"use client";
import { createContext, useCallback, useEffect, useState, type ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { WordsBone } from "@/components/app/bones.tsx";
import { PickOne } from "@/components/app/fields.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import { SearchField } from "@/components/app/search-field.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import type { cancelImport, cancelMovement, history } from "@/contracts/copies.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { MovementKind, Range } from "@/contracts/values.ts";
import { ChartFollows } from "@/features/copies/index.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import type { Scope } from "@/lib/game.ts";
import { cn } from "@/lib/utils.ts";
import type { Choices, Filters } from "./choices.ts";
import { useChoices } from "./use-choices.ts";

/** Without a movement there is nothing to filter and to count: what says it has `data-nothing`. */
const NOT_ALONE = "[main:has([data-nothing])_&]:hidden";

export type Doors = { onCancel: Action<typeof cancelMovement>; onCancelImport: Action<typeof cancelImport> };
/** The newest answer of any page of the list. The totals in it are of the whole list. */
export type Latest = { data: OutputOf<typeof history>; again: () => void };
type Screen = Doors & {
  game: Scope;
  /** What is asked: the filters, with the words of the search after a pause. */
  filters: Filters;
  pages: number;
  change: (some: Partial<Choices>) => void;
  latest: Latest | null;
  tell: (latest: Latest) => void;
};
export const Around = createContext<Screen | null>(null);

/** The page of the movements. `children` is the block `FirstMovements`, with the list. */
export function HistoryScreen({ children, ...doors }: Doors & { children: ReactNode }) {
  const t = useT("history");
  const { game, choices: { pages, ...filters }, change } = useChoices();
  const [search, setSearch] = useState(filters.search);
  const [latest, setLatest] = useState<Latest | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(filters.search), 250);
    return () => clearTimeout(timer);
  }, [filters.search]);
  const tell = useCallback((next: Latest) => setLatest(next), []);
  const data = latest?.data;
  const totals = data && { rows: data.rows, copiesIn: data.copiesIn, copiesOut: String(data.copiesOut) };
  return (
    <Page>
      <PageHeader
        title={game ? <span className="flex items-center gap-3"><GameMark game={game} className="size-6" />{t("title")}</span> : t("title")}
        description={<span role="status" className={NOT_ALONE}>{totals ? t("summary", totals) : <WordsBone text={t("summary", { rows: 100, copiesIn: 100, copiesOut: "10" })} />}</span>}
      />
      <FilterBar filters={filters} onChange={change} />
      <ChartFollows from={data?.waitingFrom} again={() => latest?.again()} />
      <Around value={{ ...doors, game, filters: { ...filters, search }, pages, change, latest, tell }}>{children}</Around>
      <PricesNote />
    </Page>
  );
}

function FilterBar({ filters: { search, kind, days }, onChange }: { filters: Filters; onChange: (some: Partial<Filters>) => void }) {
  const t = useT("history");
  const kinds = useT("common.kind");
  const ranges = useT("common.range");
  return (
    <div className={cn("flex flex-wrap items-center gap-2", NOT_ALONE)}>
      <SearchField value={search} onChange={(next) => onChange({ search: next })} label={t("search")} className="min-w-0 flex-1 basis-56 bg-card dark:bg-card" />
      <PickOne
        label={t("kind")}
        value={kind ?? "all"}
        onChange={(next) => onChange({ kind: next === "all" ? null : next })}
        options={[{ value: "all", label: t("everyKind") }, ...MovementKind.options.map((value) => ({ value, label: kinds(value) }))]}
        className="w-40 bg-card dark:bg-card dark:hover:bg-muted"
      />
      <Segmented
        label={t("period")}
        value={days}
        onChange={(next) => onChange({ days: next })}
        options={[...[...Range.values].map((value) => ({ value, label: ranges(`${value}`) })), { value: null, label: t("always") }]}
      />
    </div>
  );
}
