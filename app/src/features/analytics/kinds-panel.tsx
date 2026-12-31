"use client";
import type { ReactNode } from "react";
import { Amount } from "@/components/app/amount.tsx";
import { WordBone } from "@/components/app/bones.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OutputOf } from "@/contracts/core.ts";
import type { kinds } from "@/contracts/analytics.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { Note } from "./note.tsx";

type Cells = { key: string; name: ReactNode; numbers: readonly ReactNode[] };
const NUMBER = "text-right tabular-nums last:pr-0";

function KindsTable({ rows, total }: { rows: readonly Cells[]; total: readonly ReactNode[] }) {
  const t = useT("analytics");
  const line = ({ key, name, numbers }: Cells) => (
    <TableRow key={key} className="hover:bg-transparent">
      <TableCell className="pl-0">{name}</TableCell>
      {numbers.map((value, i) => <TableCell key={i} className={NUMBER}>{value}</TableCell>)}
    </TableRow>
  );
  return (
    <Table className="-mt-2">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-0">{t("kinds.kind")}</TableHead>
          {(["in", "out", "paid"] as const).map((name) => <TableHead key={name} className={cn(NUMBER, "font-medium")}>{t(`kinds.${name}`)}</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>{rows.map(line)}</TableBody>
      <TableFooter className="bg-transparent">{line({ key: "total", name: t("total"), numbers: total })}</TableFooter>
    </Table>
  );
}

/** How many copies came in and went away, for each kind of movement. */
export function KindsPanel({ kinds: all, paid, withoutAmount }: OutputOf<typeof kinds>) {
  const t = useT("analytics.kinds");
  const words = useT("common.kind");
  const { integer } = useFormat();
  const count = (n: number) => (n > 0 ? integer(n) : "");
  const sum = (of: "added" | "removed") => integer(all.reduce((total, row) => total + row[of], 0));
  if (all.length === 0) return <Panel title={t("title")}><Note>{t("none")}</Note></Panel>;
  return (
    <Panel title={t("title")}>
      <KindsTable
        rows={all.map(({ kind, added, removed }) => ({ key: kind, name: words(kind), numbers: [count(added), count(removed), kind === "purchase" && paid !== null && <Amount key="paid" value={paid} />] }))}
        total={[sum("added"), sum("removed"), ""]}
      />
      {all.some(({ kind }) => kind === "purchase") && <p className="mt-3 text-xs text-muted-foreground">{t("note")}{withoutAmount > 0 && ` ${t("withoutAmount", { n: withoutAmount })}`}</p>}
    </Panel>
  );
}

const BONES = [<WordBone key="in" chars={3} />, <WordBone key="out" chars={2} />, <WordBone key="paid" chars={7} />];
export const KindsPanelBones = () => (
  <Panel title={useT("analytics.kinds")("title")}>
    <KindsTable rows={["1", "2", "3", "4", "5"].map((key) => ({ key, name: <WordBone chars={9} />, numbers: BONES }))} total={BONES} />
  </Panel>
);
