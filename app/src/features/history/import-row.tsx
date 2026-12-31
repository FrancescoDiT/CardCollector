"use client";
import { ChevronDownIcon, FileUpIcon, Undo2Icon } from "lucide-react";
import { use, useId, useRef, useState } from "react";
import type { z } from "zod";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { importRows, type ImportItem } from "@/contracts/copies.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useOnce, type Block } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { useLive } from "@/lib/live.tsx";
import { useNear } from "@/lib/use-near.ts";
import { cn } from "@/lib/utils.ts";
import { questionOf } from "./choices.ts";
import { Around } from "./history-screen.tsx";
import { MovementBones, MovementRow, RefusedNote, useRefusal } from "./movement-row.tsx";

type Item = z.output<typeof ImportItem>;

/** The rows of one file, closed until asked. The cancel takes away the whole file, also the rows that a filter hides. */
export function ImportRow({ item, block, done }: { item: Item; block: Block; done: () => void }) {
  const t = useT("history.file");
  const words = useT("common");
  const { onCancelImport } = use(Around)!;
  const { dayMedium, integer } = useFormat();
  const id = useId();
  const [open, setOpen] = useState(false);
  const send = useSender(onCancelImport);
  const { refused, refuse, forget } = useRefusal();
  const { importId, fileName, rows, allRows, copies, firstDay, lastDay } = item;
  const [cancel, off] = useOnce(async () => {
    forget();
    const answer = await send({ importId });
    if (answer.ok) {
      sayWithUndo(t("cancelled", { copies: answer.data.copies }), answer.changeId!);
      done();
    } else refuse(answer.error);
    return answer;
  }, block);
  const facts = [
    rows < allRows ? t("shown", { shown: integer(rows), total: integer(allRows) }) : t("rows", { n: rows }),
    firstDay !== lastDay && t("dates", { from: dayMedium(firstDay), to: dayMedium(lastDay) }),
  ].filter(Boolean);
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          title={t(open ? "close" : "open")}
          onClick={() => setOpen(!open)}
          className="group flex min-w-0 flex-1 basis-56 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted"><FileUpIcon aria-hidden className="size-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium wrap-anywhere group-hover:underline">{fileName ? t("named", { name: fileName }) : t("title")}</span>
            <span className="block text-xs text-muted-foreground">{facts.join(" · ")}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold tabular-nums">+{words("copies", { n: copies })}</span>
          <ChevronDownIcon aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
        <Button variant="outline" size="sm" aria-disabled={off || undefined} onClick={() => void cancel()}><Undo2Icon />{t("cancel")}</Button>
      </div>
      {refused && <RefusedNote error={refused}>{refused.code === "importInUse" && ` ${t("hint")}`}</RefusedNote>}
      <div id={id} hidden={!open} className="mt-2 border-l-2 pl-3">{open && <Rows item={item} />}</div>
    </li>
  );
}

function Rows({ item }: { item: Item }) {
  const t = useT("history");
  const [pages, setPages] = useState(1);
  const area = useRef<HTMLDivElement>(null);
  const left = item.rows - pages * PAGE_SIZE;
  return (
    <div ref={area} tabIndex={-1} className="outline-none">
      <div className="divide-y">
        {Array.from({ length: Math.min(pages, Math.ceil(item.rows / PAGE_SIZE)) }, (_, i) => <RowsPage key={i} item={item} page={i + 1} done={() => area.current?.focus()} />)}
      </div>
      {left > 0 && <Button variant="outline" size="sm" className="my-2" onClick={() => setPages(pages + 1)}>{t("more", { n: Math.min(PAGE_SIZE, left) })}</Button>}
    </div>
  );
}

function RowsPage({ item: { importId, rows, firstDay, lastDay }, page, done }: { item: Item; page: number; done: () => void }) {
  const { game, filters } = use(Around)!;
  const place = useRef<HTMLDivElement>(null);
  const near = useNear(place);
  const live = useLive(importRows, near ? { ...questionOf(game, filters, page), importId } : null);
  const [shown, setShown] = useState(live.data);
  if (live.data && live.data !== shown) setShown(live.data);
  return (
    <div ref={place} data-old={live.old || undefined} className="later">
      {shown ? <ul className="divide-y">{shown.items.map((one) => <MovementRow key={one.movementId} movement={one} block={live} done={done} withDay={firstDay !== lastDay} />)}</ul>
        : live.error ? <Failed code={live.error.code} again={live.again} />
        : <Waiting><MovementBones rows={Math.min(PAGE_SIZE, rows - (page - 1) * PAGE_SIZE)} /></Waiting>}
    </div>
  );
}
