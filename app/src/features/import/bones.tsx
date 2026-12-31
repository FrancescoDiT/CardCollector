import { Bone, CardBone, TextBones } from "@/components/app/bones.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { RowsFrame } from "./rows-table.tsx";

/** One page of rows that is on its way. */
export function RowBones({ rows }: { rows: number }) {
  return (
    <TableBody aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <TableRow key={i} className="hover:bg-transparent">
          <TableCell className="align-top"><Bone className="h-3 w-4" /></TableCell>
          <TableCell className="align-top max-sm:hidden"><Bone className="h-3 w-16" /></TableCell>
          <TableCell className="w-full min-w-48 align-top">
            <Bone className="mt-0.5 mb-2 h-3 w-16 sm:hidden" />
            <div className="flex items-start gap-3">
              <CardBone className="w-9 shrink-0" />
              <span className="flex flex-1 flex-col gap-2 pt-0.5">
                <Bone className="h-3.5 max-w-full" style={{ width: `${11 - (i % 3) * 2}rem` }} />
                <Bone className="h-3 w-24" />
              </span>
            </div>
            <Bone className="mt-1.5 mb-0.5 h-3 w-40 lg:hidden" />
          </TableCell>
          {["w-4", "w-16", "w-14", "w-20", "w-16"].map((width, cell) => <TableCell key={cell} className="align-top max-lg:hidden"><Bone className={cn("h-3.5", width)} /></TableCell>)}
        </TableRow>
      ))}
    </TableBody>
  );
}

/** The two steps after the file, while the first one is being read. */
export function StepBones() {
  const t = useT("importFile");
  return (
    <div className="flex flex-col gap-(--space-gap)">
      <Panel title={t("columns.title")} description={t("columns.hint")}><TextBones lines={4} /></Panel>
      <Panel title={t("rows.title")}><RowsFrame><RowBones rows={6} /></RowsFrame></Panel>
    </div>
  );
}
