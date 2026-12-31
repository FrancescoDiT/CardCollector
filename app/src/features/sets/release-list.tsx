"use client";
import { PackageSearchIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { WordBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { MorePages } from "@/components/app/next-pages.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { OutputOf } from "@/contracts/core.ts";
import { list, type counts as countsContract, type remind } from "@/contracts/sets.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { Around } from "@/lib/block.tsx";
import type { Action } from "@/lib/calls.ts";
import type { Drawn } from "@/lib/live.tsx";
import { cn } from "@/lib/utils.ts";
import { questionOf, type Filters, type PartName } from "./choices.ts";
import { useLiveBlock } from "./live-block.ts";
import { ReleaseRow, RowBones, type SetRow } from "./release-row.tsx";
import { useScreen, useTellCounts } from "./sets-screen.tsx";

type Answer = OutputOf<typeof list>;
type Doors = { onRemind: Action<typeof remind> };
const PARTS = ["coming", "released"] as const;

/** The sets to come, today, and the sets that are out. `drawn` has the first page of the parts that the address asks for. */
export function ReleaseList({ counts, drawn, onRemind }: { counts: OutputOf<typeof countsContract>; drawn: { [Part in PartName]?: Drawn<typeof list> } } & Doors) {
  const { filters: { part } } = useScreen();
  const [totals, setTotals] = useState<{ [Part in PartName]?: number }>({ coming: drawn.coming?.data.total, released: drawn.released?.data.total });
  useTellCounts(counts);
  const shown = PARTS.filter((one) => part === "all" || part === one);
  const none = shown.every((one) => totals[one] === 0);
  return (
    <div className="flex flex-col gap-(--space-gap)">
      {none && <NoSets />}
      {/* A part without sets stays there, out of sight: it asks again when a filter changes. */}
      {shown.map((one) => (
        <div key={one} className={cn("contents", totals[one] === 0 && "[&>*]:hidden")}>
          {one === "released" && part === "all" && totals.coming !== 0 && <Today />}
          <Part part={one} drawn={drawn[one]} onTotal={(total) => setTotals((was) => (was[one] === total ? was : { ...was, [one]: total }))} onRemind={onRemind} />
        </div>
      ))}
    </div>
  );
}

function PartPanel({ part, children }: { part: PartName; children: ReactNode }) {
  const t = useT("sets");
  return <Panel title={t(part)} description={part === "coming" && t("comingHint")} className={cn(part === "coming" && "border-dashed")}>{children}</Panel>;
}

function Part({ part, drawn, onTotal, onRemind }: { part: PartName; drawn?: Drawn<typeof list>; onTotal: (total: number) => void } & Doors) {
  const { pages, more } = useScreen();
  const [newest, setNewest] = useState<Answer | null>(drawn?.data ?? null);
  const [lastMonths, setLastMonths] = useState<Readonly<Record<number, string>>>({});
  const open = Math.min(pages[part], newest?.pages ?? 1);
  return (
    <PartPanel part={part}>
      <div className="@container">
        {Array.from({ length: open }, (_, i) => (
          <OnePage
            key={i}
            part={part}
            page={i + 1}
            drawn={i === 0 ? drawn : undefined}
            monthBefore={i === 0 ? null : (lastMonths[i] ?? null)}
            onAnswer={(answer) => {
              const last = answer.items.at(-1);
              if (last) setLastMonths((months) => ({ ...months, [i + 1]: monthOf(last) }));
              setNewest(answer);
              onTotal(answer.total);
            }}
            onRemind={onRemind}
          />
        ))}
      </div>
      {newest && <MorePages total={newest.total} open={open} onMore={() => more(part)} />}
    </PartPanel>
  );
}

/** "2026-12", or nothing for a set without a date. */
const monthOf = ({ releasedOn }: SetRow) => releasedOn?.slice(0, 7) ?? "";

function byMonth(items: readonly SetRow[]): [string, SetRow[]][] {
  const months = new Map<string, SetRow[]>();
  for (const set of items) months.set(monthOf(set), [...(months.get(monthOf(set)) ?? []), set]);
  return [...months];
}

/** `monthBefore` is the last month of the page before, null for the first page. When this page goes on with it there is no second heading, and the line is not interrupted. */
function OnePage({ part, page, drawn, monthBefore, onAnswer, onRemind }: {
  part: PartName;
  page: number;
  drawn?: Drawn<typeof list>;
  monthBefore: string | null;
  onAnswer: (answer: Answer) => void;
} & Doors) {
  const { game, filters } = useScreen();
  const live = useLiveBlock(list, { ...questionOf(game, filters, part), page }, drawn);
  const { data, old, error, again } = live;
  const tell = useRef(onAnswer);
  useEffect(() => { tell.current = onAnswer; });
  useEffect(() => { if (data) tell.current(data); }, [data]);
  return (
    <div data-old={old || undefined} className="later">
      {error && <Failed code={error.code} again={again} />}
      {data ? (
        <Around value={live}>
          {byMonth(data.items).map(([month, sets], i) => <Month key={month} month={month} sets={sets} part={part} goesOn={i === 0 && month === monthBefore} onRemind={onRemind} />)}
        </Around>
      ) : !error && <Waiting><MonthsBones months={[PAGE_SIZE / 4]} part={part} /></Waiting>}
    </div>
  );
}

const MONTH = "grid @lg:grid-cols-[6.75rem_1fr]";
const NAME = "pt-3 pb-1 text-xs font-medium text-muted-foreground first-letter:uppercase @lg:pt-4";
/** The line of the months: with dashes for what is to come. */
const lineOf = (part: PartName) => cn("ml-1.5 min-w-0 border-l @lg:col-start-2", part === "coming" ? "border-dashed border-muted-foreground/60" : "border-muted-foreground/40");

function Month({ month, sets, part, goesOn, onRemind }: { month: string; sets: SetRow[]; part: PartName; goesOn: boolean } & Doors) {
  const t = useT("sets");
  const { monthLong } = useFormat();
  const name = month ? monthLong(`${month}-01`) : t("noDate");
  return (
    <section aria-label={name} className={MONTH}>
      {!goesOn && <h3 className={NAME}>{name}</h3>}
      <ul className={lineOf(part)}>{sets.map((set) => <ReleaseRow key={set.setId} set={set} onRemind={onRemind} />)}</ul>
    </section>
  );
}

/** Between what is coming and what is out. */
function Today() {
  const t = useT("sets");
  const { today } = useFrame();
  const { dayOfMonth } = useFormat();
  return <p className="flex items-center gap-3 text-xs font-medium before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">{t("today", { date: dayOfMonth(today) })}</p>;
}

/** Nothing for these filters, or no set at all: on the first day of the server the catalogue is empty. */
function NoSets() {
  const t = useT("sets.none");
  const { filters: { part, search, ownedOnly }, clear } = useScreen();
  const filtered = part !== "all" || search !== "" || ownedOnly;
  return (
    <Empty className="border py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon"><PackageSearchIcon /></EmptyMedia>
        <EmptyTitle>{t(filtered ? "title" : "emptyTitle")}</EmptyTitle>
        <EmptyDescription>{t(filtered ? "text" : "emptyText")}</EmptyDescription>
      </EmptyHeader>
      {filtered && <EmptyContent><Button variant="outline" onClick={clear}>{t("clear")}</Button></EmptyContent>}
    </Empty>
  );
}

/** `months` has the number of rows of each one. */
const MonthsBones = ({ months, part }: { months: readonly number[]; part: PartName }) => (
  <div aria-hidden className="@container">
    {months.map((rows, i) => (
      <div key={i} className={MONTH}>
        <p className={NAME}><WordBone chars={13} /></p>
        <ul className={lineOf(part)}><RowBones rows={rows} future={part === "coming"} /></ul>
      </div>
    ))}
  </div>
);

export const ReleasesBones = ({ part }: { part: Filters["part"] }) => (
  <div className="flex flex-col gap-(--space-gap)">
    {part !== "released" && <PartPanel part="coming"><MonthsBones months={[2, 1, 1]} part="coming" /></PartPanel>}
    {part === "all" && <Today />}
    {part !== "coming" && <PartPanel part="released"><MonthsBones months={[1, 4, 3, 4]} part="released" /></PartPanel>}
  </div>
);
