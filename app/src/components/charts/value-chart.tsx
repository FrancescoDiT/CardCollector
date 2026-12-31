"use client";
import type { ReactElement } from "react";
import { Area, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { useMoney } from "@/components/app/amount.tsx";
import { ChartContainer } from "@/components/ui/chart";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { TipBox } from "./chart-panel.tsx";
import { useAmountAxis, useDayAxis } from "./line-chart.tsx";

/** One amount for each line, in the same order. A null leaves a gap. `old` is a day whose prices never arrived, so it has the ones of the days before. */
export type ValuePoint = { day: string; values: readonly (string | null)[]; old?: boolean };
type Dot = { key?: unknown; cx?: number; cy?: number; index?: number };

/** The value of many cards over time. One line has its area below. Several have the same axis, and need a `Legend`. */
export function ValueChart({ points, lines, className }: { points: readonly ValuePoint[]; lines: readonly { label: string; color: string }[]; className?: string }) {
  const t = useT("common");
  const { full } = useMoney();
  const { dayLong } = useFormat();
  // The amounts become numbers only to be drawn. What is written comes from the texts.
  const rows = points.map(({ day, values }) => ({ day, ...values.map((value) => (value === null ? null : Number(value))) }));
  const amounts = points.flatMap(({ values }) => values.filter((value) => value !== null).map(Number));
  const [low, high] = [Math.min(...amounts), Math.max(0, ...amounts)];
  // Small moves need an axis that does not start from zero. Then the area is not filled: it would look like a part of something.
  const cut = lines.length === 1 && amounts.length > 0 && low > high / 2;

  /** The line has no marks, except for an amount alone between two gaps and for the days with old prices. */
  const dotOf = (line: number) => function dot({ key, cx, cy, index = 0 }: Dot): ReactElement {
    const at = (i: number) => points[i]?.values[line] ?? null;
    const old = points[index]?.old === true;
    const alone = at(index - 1) === null && at(index + 1) === null;
    if (at(index) === null || !(old || alone)) return <g key={String(key)} />;
    const { color } = lines[line]!;
    return <circle key={String(key)} data-old={old || undefined} cx={cx} cy={cy} r={old ? 3 : 4} fill={old ? "var(--card)" : color} stroke={color} strokeWidth={old ? 1.5 : 0} />;
  };
  const drawn = (line: number) => ({
    dataKey: String(line),
    type: "monotone" as const,
    stroke: lines[line]!.color,
    strokeWidth: 2,
    dot: dotOf(line),
    activeDot: { r: 5, stroke: "var(--card)", strokeWidth: 2, fill: lines[line]!.color },
    isAnimationActive: false,
  });

  return (
    <ChartContainer config={{}} className={cn("aspect-auto h-64 w-full", className)}>
      <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={48} tickMargin={8} {...useDayAxis(points)} />
        <YAxis tickLine={false} axisLine={false} width={64} {...useAmountAxis(cut ? low : 0, high)} />
        <Tooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
          content={({ active, label }) => {
            const point = active ? points.find(({ day }) => day === label) : undefined;
            if (!point) return null;
            const written = (value: string | null | undefined) => (value == null ? t("price.none") : full(value));
            return <TipBox title={dayLong(point.day)} rows={lines.map((line, i) => ({ ...line, value: written(point.values[i]) }))} note={point.old ? t("chart.oldPrices") : undefined} />;
          }}
        />
        {lines.length === 1 ? <Area {...drawn(0)} fill={lines[0]!.color} fillOpacity={cut ? 0 : 0.1} /> : lines.map(({ label }, i) => <Line key={label} {...drawn(i)} />)}
      </ComposedChart>
    </ChartContainer>
  );
}
