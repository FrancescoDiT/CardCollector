"use client";
import { Bone } from "@/components/app/bones.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Game } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { useGame } from "@/lib/game.ts";
import { cn } from "@/lib/utils.ts";

/** Before the numbers and before the code of the diagram: the boxes without names, and no bands, because their width is a number. */
export function FlowBones() {
  const t = useT("collections");
  const words = useT("common");
  const games = useGame() === null ? Game.options.length : 1;
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <Panel title={t("flow.title")} description={t("flow.hint")} bodyClassName="p-0 pt-3">
        <div aria-hidden className="h-[24rem] overflow-hidden rounded-b-xl border-t p-4 sm:h-[34rem]">
          <div className="mx-auto flex h-full max-w-[63rem] items-center justify-between">
            <div className="flex w-[22%] flex-col gap-9">{Array.from({ length: games }, (_, i) => <Bone key={i} className="h-12 rounded-xl sm:h-18" />)}</div>
            <Bone className="h-3/5 w-[23%] rounded-xl sm:h-4/5" />
            <div className="flex w-[27%] flex-col gap-3 sm:gap-4">{Array.from({ length: 5 }, (_, i) => <Bone key={i} className="h-11 rounded-xl sm:h-17" />)}</div>
          </div>
        </div>
      </Panel>
      <div className="grid items-start gap-(--space-gap) lg:grid-cols-2">
        {/* With more than one game there is also the total. */}
        <Panel title={t("flow.byGame")}><TableBones head={[t("game"), t("copies"), t("assigned"), t("free")]} rows={games > 1 ? games + 1 : 1} /></Panel>
        <Panel title={t("flow.byCollection")}><TableBones head={[t("flow.collection"), t("copies"), words("value")]} rows={5} /></Panel>
      </div>
    </div>
  );
}

const TableBones = ({ head, rows }: { head: readonly string[]; rows: number }) => (
  <Table>
    <TableHeader><TableRow>{head.map((cell, i) => <TableHead key={cell} className={cn(i > 0 && "text-right")}>{cell}</TableHead>)}</TableRow></TableHeader>
    <TableBody aria-hidden>
      {Array.from({ length: rows }, (_, row) => (
        <TableRow key={row} className="hover:bg-transparent">
          {head.map((cell, i) => <TableCell key={cell}><span className="flex h-5 items-center"><Bone className={i === 0 ? "h-3.5 w-28" : "ml-auto h-3.5 w-9"} /></span></TableCell>)}
        </TableRow>
      ))}
    </TableBody>
  </Table>
);
