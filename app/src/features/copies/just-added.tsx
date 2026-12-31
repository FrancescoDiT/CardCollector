"use client";
import { Undo2Icon } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Amount, EstimateTag, LeftOut, TotalAmount } from "@/components/app/amount.tsx";
import { RowBones } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { CopyLine } from "@/components/cards/code-line.tsx";
import { Button } from "@/components/ui/button";
import { justAdded } from "@/contracts/copies.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Block } from "@/lib/block.tsx";
import { useLive } from "@/lib/live.tsx";
import { ChartFollows } from "./chart-follows.tsx";
import { forgetFirst, useKept } from "./kept.ts";
import { useTakeBack } from "./use-take-back.ts";

type Item = OutputOf<typeof justAdded>["items"][number];

/** What was added since the app was opened, the newest first, each with its undo. `estimate` when no other block of the page says that the amounts are estimates. */
export function JustAdded({ estimate, className }: { estimate: boolean; className?: string }) {
  const t = useT("copies.justAdded");
  const words = useT("common");
  const { first } = useKept();
  const live = useLive(justAdded, first === null ? null : { since: first });
  const { data, error, old, again } = live;
  const list = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLUListElement>(null);
  const forgotten = error?.code === "notFound" && !old;
  useEffect(() => { if (forgotten) forgetFirst(); }, [forgotten, first]);
  const rows = data?.items ?? [];
  const newest = rows[0]?.changeId;
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [newest]);
  return (
    <Panel
      title={t("title")}
      description={data && data.copies > 0 && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{words("copies", { n: data.copies })}</span>
          <TotalAmount total={data.value} className="font-medium text-foreground" />
          {estimate && data.value.priced > 0 && <EstimateTag />}
        </span>
      )}
      className={className}
    >
      {error && !forgotten && !data ? <Failed code={error.code} again={again} /> : first !== null && !data ? <Waiting><RowBones rows={1} columns={1} picture /></Waiting> : (
        <div ref={list} tabIndex={-1} data-old={old || undefined} className="later flex flex-col gap-4 outline-none">
          {rows.length === 0 ? <p className="text-sm text-muted-foreground">{t("empty")}</p> : (
            <ul ref={scroller} className="-my-3 max-h-[70vh] divide-y overflow-y-auto">
              {rows.map((item) => <Row key={item.changeId} item={item} block={live} focusList={() => list.current?.focus()} />)}
            </ul>
          )}
          {data && data.value.priced > 0 && <LeftOut total={data.value} className="text-xs text-muted-foreground empty:hidden" />}
          <ChartFollows from={data?.waitingFrom} again={again} />
        </div>
      )}
    </Panel>
  );
}

function Row({ item: { changeId, copy, copies, day, price, collection }, block, focusList }: { item: Item; block: Block; focusList: () => void }) {
  const t = useT("copies.justAdded");
  const words = useT("common");
  const dated = useT("copies.day");
  const { today } = useFrame();
  const { dayMedium, integer } = useFormat();
  const name = copy.printing.name.text;
  const [takeBack, off] = useTakeBack(block, () => {
    toast(t("undone", { name }));
    focusList(); // the button goes away with its row
  });
  const label = t("undo", { n: integer(copies), name });
  return (
    <li className="flex items-start gap-3 py-3">
      <CardArt card={copy.printing} size="small" className="w-11 shrink-0" />
      <div className="min-w-0 flex-1">
        <CardLink card={copy.printing} className="block truncate text-sm font-medium" />
        <CopyLine copy={copy} />
        <p className="text-xs text-muted-foreground">
          {price === null ? `${words("copies", { n: copies })} · ${words("price.none")}` : <>{integer(copies)} × <Amount value={price} /></>}
          {collection && ` · ${collection.name}`}
        </p>
        {day !== today && <p className="text-xs font-medium">{dated("dated", { date: dayMedium(day) })}</p>}
      </div>
      <Button variant="ghost" size="icon-sm" aria-label={label} title={label} aria-disabled={off || undefined} onClick={() => void takeBack(changeId)}><Undo2Icon /></Button>
    </li>
  );
}
