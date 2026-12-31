"use client";
import { ChartLineIcon, TableIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Panel } from "@/components/app/panel.tsx";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";

export type ChartTable = { head: readonly string[]; rows: readonly (readonly ReactNode[])[] };

type ChartPanelProps = {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** The same numbers of the chart. Null when there is nothing to draw: the panel stays the same one, so what is inside keeps the focus. */
  table: ChartTable | null;
  /** Stays above the chart and above the table: the choices, and the number that the chart is about. */
  above?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
};

/** A panel with a chart and its twin, a table, so no number is only under the mouse. */
export function ChartPanel({ title, description, action, table, above, children, className, bodyClassName }: ChartPanelProps) {
  const t = useT("common.chart");
  const [asTable, setAsTable] = useState(false);
  const label = t(asTable ? "asChart" : "asTable");
  return (
    <Panel
      title={title}
      description={description}
      className={className}
      bodyClassName={bodyClassName}
      action={(action || table) && (
        <div className="-my-1 flex max-w-full items-center gap-1">
          {action}
          {table && <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={() => setAsTable(!asTable)}>{asTable ? <ChartLineIcon /> : <TableIcon />}</Button>}
        </div>
      )}
    >
      {above}
      {asTable && table ? <Twin table={table} /> : children}
    </Panel>
  );
}

function Twin({ table: { head, rows } }: { table: ChartTable }) {
  const side = (column: number) => cn(column > 0 && "text-right tabular-nums");
  return (
    // It scrolls, so the keyboard has to reach it.
    <div role="region" tabIndex={0} aria-label={head.join(", ")} className="mt-3 max-h-72 overflow-auto rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <Table>
        <TableHeader><TableRow>{head.map((cell, i) => <TableHead key={cell} className={side(i)}>{cell}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{rows.map((row, r) => <TableRow key={r}>{row.map((cell, i) => <TableCell key={i} className={side(i)}>{cell}</TableCell>)}</TableRow>)}</TableBody>
      </Table>
    </div>
  );
}

/** What is under the pointer in a chart: the value first, then its name. */
export function TipBox({ title, rows, note }: { title: string; rows: readonly { label: string; value: string; color?: string }[]; note?: string }) {
  return (
    <div className="min-w-36 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <p className="mb-1 text-muted-foreground">{title}</p>
      {rows.map(({ label, value, color }) => (
        <p key={label} className="flex items-center gap-2">
          {color && <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: color }} />}
          <span className="font-semibold tabular-nums">{value}</span>
          <span className="text-muted-foreground">{label}</span>
        </p>
      ))}
      {note && <p className="mt-1 max-w-52 text-muted-foreground">{note}</p>}
    </div>
  );
}
