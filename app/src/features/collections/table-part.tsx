"use client";
// The cards of a collection in a table: one row for each language and condition, and one for each missing card.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bone } from "@/components/app/bones.tsx";
import { Failed } from "@/components/app/later.tsx";
import { MorePages } from "@/components/app/next-pages.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { copies } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { Around, useBlock } from "@/lib/block.tsx";
import { read } from "@/lib/calls.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { useNear } from "@/lib/use-near.ts";
import { cn } from "@/lib/utils.ts";
import { CardCellBones } from "./card-cell.tsx";
import { landOn } from "./land-on.ts";
import { NothingFound } from "./nothing.tsx";
import { useScreen, type One } from "./screen.ts";
import { CopiesRow, MissingRow } from "./table-rows.tsx";
import { questionOf, tableInput } from "./view.ts";

type Answer = OutputOf<typeof copies>;

export function TablePart({ collection: { takes }, drawn }: { collection: One; drawn?: Drawn<typeof copies> }) {
  const { collectionId, asked, change, showRef } = useScreen();
  const [first, setFirst] = useState<Answer | null>(drawn?.data ?? null);
  const open = Math.max(1, Math.min(asked.page, first?.pages ?? asked.page));
  const nothing = first?.total === 0 && asked.search !== "";

  const area = useRef<HTMLDivElement>(null);
  /** The card to go to, as soon as its page is here. */
  const landing = useRef<string | null>(null);
  const land = () => {
    const row = `[data-holding="${landing.current}"]`;
    if (landing.current === null || !area.current?.querySelector(row)) return;
    landing.current = null;
    landOn(area.current, row);
  };
  useEffect(() => {
    showRef.current = async (find) => {
      const answer = await read(copies, { ...questionOf(collectionId, asked), find });
      if (!answer?.ok || answer.data.found === null) return;
      const { page, items, found } = answer.data;
      const row = items[found];
      if (row?.kind !== "copies") return;
      landing.current = row.holdingId;
      change((now) => (now.page < page ? { page } : null));
      land();
    };
    return () => { showRef.current = null; };
  });
  return (
    <div ref={area}>
      {nothing && <NothingFound />}
      <div className={cn(nothing && "hidden")}>
        <Frame>
          {Array.from({ length: open }, (_, i) => (
            <OnePage
              key={i}
              page={i + 1}
              rows={Math.min(PAGE_SIZE, (first?.total ?? PAGE_SIZE) - i * PAGE_SIZE)}
              drawn={i === 0 ? drawn : undefined}
              // With one expansion the set is the same in every row.
              sets={takes.kind !== "set"}
              onRows={(answer) => { if (i === 0) setFirst(answer); land(); }}
            />
          ))}
        </Frame>
      </div>
      {first && <MorePages total={first.total} open={open} onMore={() => change({ page: open + 1 })} byItself />}
    </div>
  );
}

/** It asks only while it is less than a screen away, and keeps what it has shown. */
function OnePage({ page, rows, drawn, sets, onRows }: { page: number; rows: number; drawn?: Drawn<typeof copies>; sets: boolean; onRows: (answer: Answer) => void }) {
  const { collectionId, asked } = useScreen();
  const block = useBlock();
  const place = useRef<HTMLTableSectionElement>(null);
  const near = useNear(place) || page === 1;
  const live = useLive(copies, near ? tableInput(collectionId, asked, page) : null, drawn);
  const { data, error, asked: reading, again } = live;
  const words = JSON.stringify(questionOf(collectionId, asked));
  const [shown, setShown] = useState<{ words: string; data: Answer } | null>(null);
  const other = shown !== null && shown.words !== words;
  if (data && !live.old && !error && (shown?.data !== data || other)) setShown({ words, data });
  const answer = shown?.data;
  const tell = useRef(onRows);
  useEffect(() => { tell.current = onRows; });
  useEffect(() => { if (answer) tell.current(answer); }, [answer]);
  return (
    <Around value={{ asked: reading, old: live.old || block.old, error }}>
      <tbody ref={place} data-old={(other && !error) || undefined} className="*:transition-opacity *:duration-200 data-old:*:opacity-55">
        {error && <TableRow><TableCell colSpan={6} className="whitespace-normal"><Failed code={error.code} again={again} /></TableCell></TableRow>}
        {answer?.items.map((row) => (row.kind === "copies" ? <CopiesRow key={row.holdingId} row={row} /> : <MissingRow key={`missing-${row.printing.printingId}`} row={row} sets={sets} />))}
        {!answer && !error && <Bones rows={rows} />}
      </tbody>
    </Around>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const t = useT("collections");
  const words = useT("common");
  return (
    <Panel bodyClassName="p-0 sm:px-3">
      <Table className="[&>tbody:last-child>tr:last-child]:border-0">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-3">{t("table.card")}</TableHead>
            <TableHead className="hidden lg:table-cell">{t("table.set")}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t("table.price")}</TableHead>
            <TableHead className="text-center">{t("copies")}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{words("value")}</TableHead>
            <TableHead><span className="sr-only">{t("table.takeOut")}</span></TableHead>
          </TableRow>
        </TableHeader>
        {children}
      </Table>
    </Panel>
  );
}

const Bones = ({ rows }: { rows: number }) => {
  const amount = <Bone className="ml-auto h-3.5 w-14" />;
  return Array.from({ length: rows }, (_, i) => (
    <TableRow key={i} aria-hidden className="hover:bg-transparent">
      <TableCell className="w-full pl-3 sm:min-w-52"><CardCellBones /></TableCell>
      <TableCell className="hidden pr-6 lg:table-cell"><Bone className="h-3.5 w-40" /></TableCell>
      <TableCell className="hidden sm:table-cell">{amount}</TableCell>
      <TableCell><div className="flex flex-col items-center gap-1.5"><Bone className="h-8.5 w-23 rounded-lg" /><Bone className="h-2.5 w-12" /></div></TableCell>
      <TableCell className="hidden sm:table-cell">{amount}</TableCell>
      <TableCell className="pr-3"><Bone className="ml-auto h-7 w-7 lg:w-32" /></TableCell>
    </TableRow>
  ));
};

/** Before the first answer. */
export const TableBones = () => <Frame><tbody><Bones rows={12} /></tbody></Frame>;
