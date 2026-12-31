"use client";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { TipBox } from "@/components/charts/chart-panel.tsx";
import { ChartContainer } from "@/components/ui/chart";
import type { OutputOf } from "@/contracts/core.ts";
import type { added } from "@/contracts/analytics.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";

export type Added = OutputOf<typeof added>;
export type Column = Added["columns"][number];
type Games = Added["games"];
type PartOfColumn = { x?: number; y?: number; width?: number; height?: number; fill?: string; payload?: Column };

/** The part of one game in a column: round only at its free end, with 2px of air under the part above. */
function partOf(game: Games[number], games: Games) {
  const above = games.slice(games.indexOf(game) + 1);
  return function Part({ x = 0, y = 0, width = 0, height = 0, fill, payload }: PartOfColumn) {
    if (height <= 0 || width <= 0) return <g />;
    const last = !above.some((other) => (payload?.[other] ?? 0) > 0);
    const r = last ? Math.min(4, width / 2, height) : 0;
    const top = y + (last ? 0 : Math.min(2, height / 2));
    const end = y + height;
    return <path fill={fill} d={`M${x},${end}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${end}Z`} />;
  };
}

/** The copies that came in, a column for each day, week or month. `nameOf` says which days a column has. */
export function AddedColumns({ unit, columns, games, nameOf }: Added & { nameOf: (column: Column) => string }) {
  const t = useT("analytics");
  const words = useT("common.game");
  const { integer, month, dayShort } = useFormat();
  return (
    <ChartContainer config={{}} className="mt-3 aspect-auto h-64 w-full">
      <BarChart data={columns} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="from" tickLine={false} axisLine={false} minTickGap={24} tickMargin={8} tickFormatter={unit === "month" ? month : dayShort} />
        <YAxis tickLine={false} axisLine={false} width="auto" tickCount={5} allowDecimals={false} tickFormatter={integer} />
        <Tooltip
          cursor={{ fill: "var(--muted)" }}
          content={({ active, label }) => {
            const column = active ? columns.find(({ from }) => from === label) : undefined;
            if (!column) return null;
            const rows = games.map((game) => ({ label: words(game), value: integer(column[game]), color: GAME_COLOR[game] }));
            return <TipBox title={nameOf(column)} rows={games.length > 1 ? [...rows, { label: t("total"), value: integer(column.total) }] : rows} />;
          }}
        />
        {games.map((game) => <Bar key={game} dataKey={game} stackId="added" fill={GAME_COLOR[game]} maxBarSize={24} shape={partOf(game, games)} isAnimationActive={false} />)}
      </BarChart>
    </ChartContainer>
  );
}
