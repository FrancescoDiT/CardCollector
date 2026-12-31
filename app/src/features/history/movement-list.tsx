"use client";
import { HistoryIcon, PlusIcon, SearchXIcon } from "lucide-react";
import { use, useEffect, useRef, useState } from "react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { history } from "@/contracts/copies.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { dayBefore } from "@/features/copies/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Block } from "@/lib/block.tsx";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { useNear } from "@/lib/use-near.ts";
import { cn } from "@/lib/utils.ts";
import { NO_FILTERS, questionOf } from "./choices.ts";
import { Around } from "./history-screen.tsx";
import { ImportRow } from "./import-row.tsx";
import { MovementBones, MovementRow } from "./movement-row.tsx";

type History = OutputOf<typeof history>;
type Item = History["items"][number];
const dayOf = (item: Item) => (item.type === "import" ? item.lastDay : item.day);

/** The pages of the list that are open, one component for each. `drawn` is the first one, that the server has already read. */
export function MovementList({ drawn }: { drawn: Drawn<typeof history> }) {
  const t = useT("history");
  const { pages, latest, change } = use(Around)!;
  const [lastDays, setLastDays] = useState<Readonly<Record<number, string | undefined>>>({});
  const area = useRef<HTMLDivElement>(null);
  const data = latest?.data ?? drawn.data;
  const open = Math.min(pages, data.pages);
  const left = data.total - open * PAGE_SIZE;
  const focus = () => area.current?.focus();
  return (
    <>
      {data.total === 0 && (data.neverUsed ? <Never /> : <NoResult />)}
      <Panel className={cn(data.total === 0 && "hidden")}>
        <div ref={area} tabIndex={-1} role="region" aria-label={t("title")} className="outline-none">
          {Array.from({ length: open }, (_, i) => (
            <OnePage
              key={i}
              page={i + 1}
              drawn={i === 0 ? drawn : undefined}
              alone={open === 1}
              rows={Math.min(PAGE_SIZE, Math.max(1, data.total - i * PAGE_SIZE))}
              dayBefore={i === 0 ? undefined : lastDays[i]}
              onLastDay={(day) => setLastDays((days) => (days[i + 1] === day ? days : { ...days, [i + 1]: day }))}
              done={focus}
            />
          ))}
        </div>
        {left > 0 && (
          <div className="mt-6 flex justify-center">
            <Button variant="outline" onClick={() => { change({ pages: open + 1 }); if (left <= PAGE_SIZE) focus(); }}>{t("more", { n: Math.min(PAGE_SIZE, left) })}</Button>
          </div>
        )}
      </Panel>
    </>
  );
}

/**
 * It asks only while it is less than a screen away. Then what it has shown stays, with its height and with what was opened in it, until it comes near again.
 * `dayBefore` is the last day of the page before: when this one goes on with it there is no second heading.
 */
function OnePage({ page, drawn, alone, rows, dayBefore: before, onLastDay, done }: {
  page: number;
  drawn?: Drawn<typeof history>;
  alone: boolean;
  rows: number;
  dayBefore?: string;
  onLastDay: (day: string | undefined) => void;
  done: () => void;
}) {
  const { game, filters, tell } = use(Around)!;
  const place = useRef<HTMLDivElement>(null);
  const near = useNear(place) || alone; // a list without rows has no place on the screen
  const live = useLive(history, near ? questionOf(game, filters, page) : null, drawn);
  const { data, old, error, again } = live;
  const [shown, setShown] = useState<History | null>(drawn?.data ?? null);
  if (data && data !== shown) setShown(data);
  const now = useRef({ again, onLastDay });
  useEffect(() => { now.current = { again, onLastDay }; });
  useEffect(() => { if (data) tell({ data, again: () => now.current.again() }); }, [data, tell]);
  const lastDay = shown?.items.length ? dayOf(shown.items.at(-1)!) : undefined;
  useEffect(() => now.current.onLastDay(lastDay), [lastDay]);
  return (
    <div ref={place} data-old={old || undefined} className="later">
      {error && <Failed code={error.code} again={again} />}
      {shown ? byDay(shown.items).map(([day, items], i) => (
        <Day key={day} day={day} items={items} counts={shown.days.find((one) => one.day === day)} goesOn={i === 0 && day === before} first={page === 1 && i === 0} block={live} done={done} />
      )) : !error && <Waiting><MovementBones rows={rows} /></Waiting>}
    </div>
  );
}

function byDay(items: readonly Item[]): [string, Item[]][] {
  const days = new Map<string, Item[]>();
  for (const item of items) days.set(dayOf(item), [...(days.get(dayOf(item)) ?? []), item]);
  return [...days];
}

function Day({ day, items, counts, goesOn, first, block, done }: { day: string; items: Item[]; counts?: History["days"][number]; goesOn: boolean; first: boolean; block: Block; done: () => void }) {
  const t = useT("history");
  const { today } = useFrame();
  const { dayLong, integer } = useFormat();
  const near = day === today ? t("today") : day === dayBefore(today, 1) ? t("yesterday") : null;
  return (
    <section aria-label={dayLong(day)} className={cn(goesOn ? "border-t" : !first && "pt-6")}>
      {!goesOn && (
        <h2 className="flex flex-wrap items-baseline justify-between gap-x-4 border-b pb-2 text-sm font-semibold">
          <span>{dayLong(day)}{near && <span className="ml-2 font-normal text-muted-foreground">{near}</span>}</span>
          {counts && (
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {[counts.copiesIn > 0 && t("dayIn", { n: integer(counts.copiesIn) }), counts.copiesOut > 0 && t("dayOut", { n: integer(counts.copiesOut) })].filter(Boolean).join(", ")}
            </span>
          )}
        </h2>
      )}
      <ul className="divide-y">
        {items.map((item) => (item.type === "import"
          ? <ImportRow key={item.importId} item={item} block={block} done={done} />
          : <MovementRow key={item.movementId} movement={item} block={block} done={done} />))}
      </ul>
    </section>
  );
}

function Never() {
  const t = useT("history.empty");
  const add = useT("copies")("title");
  return (
    <Empty data-nothing className="min-h-[50vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon"><HistoryIcon /></EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><AppLink href="/cards/add" className={buttonVariants()}><PlusIcon />{add}</AppLink></EmptyContent>
    </Empty>
  );
}

function NoResult() {
  const t = useT("history.none");
  const { change } = use(Around)!;
  return (
    <Empty className="min-h-[40vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon"><SearchXIcon /></EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("text")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><Button onClick={() => change(NO_FILTERS)}>{t("clear")}</Button></EmptyContent>
    </Empty>
  );
}

/** Days with their rows. The list is the last block of the page, so it only has to fill the screen. */
export function HistoryBones() {
  return (
    <Panel>
      <div aria-hidden className="flex flex-col gap-6">
        {[4, 3, 5].map((rows) => (
          <div key={rows}>
            <div className="flex justify-between gap-x-4 border-b pb-2 text-sm"><Bone className="h-4 w-36" /><span className="text-xs"><WordBone chars={11} /></span></div>
            <MovementBones rows={rows} />
          </div>
        ))}
      </div>
    </Panel>
  );
}
