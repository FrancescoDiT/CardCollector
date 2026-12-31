"use client";
import { ChartBones, WordBone } from "@/components/app/bones.tsx";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import { Legend } from "@/components/charts/legend.tsx";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { AddedColumns, type Added, type Column } from "./added-columns.tsx";
import { Note } from "./note.tsx";

export function AddedPanel({ unit, columns, games }: Added) {
  const t = useT("analytics");
  const words = useT("common.game");
  const { integer, dayMedium, dayShort } = useFormat();
  const nameOf = ({ from, to }: Column) => (from === to ? dayMedium(from) : t("period.fromTo", { from: dayShort(from), to: dayMedium(to) }));
  const sum = (of: "total" | Added["games"][number]) => columns.reduce((all, column) => all + column[of], 0);
  const total = sum("total");
  const several = games.length > 1;
  const table = {
    head: [t(unit === "day" ? "day" : "added.column"), ...(several ? games.map((game) => words(game)) : []), t("added.copies")],
    rows: columns.toReversed().map((column) => [nameOf(column), ...(several ? games.map((game) => integer(column[game])) : []), integer(column.total)]),
  };
  return (
    <ChartPanel title={t("added.title")} description={t(`added.${unit}`, { n: integer(total) })} table={total > 0 ? table : null}>
      {total === 0 ? <Note>{t("added.none")}</Note> : (
        <>
          {several && <Legend items={games.map((game) => ({ label: words(game), color: GAME_COLOR[game], value: integer(sum(game)) }))} />}
          <AddedColumns unit={unit} columns={columns} games={games} nameOf={nameOf} />
        </>
      )}
    </ChartPanel>
  );
}

export const AddedPanelBones = () => (
  <Panel title={useT("analytics.added")("title")} description={<WordBone chars={28} />}><ChartBones kind="columns" height={284} className="justify-between" /></Panel>
);
