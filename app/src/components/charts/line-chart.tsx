"use client";
import { Area, CartesianGrid, ComposedChart, Tooltip, XAxis, YAxis } from "recharts";
import { useMoney } from "@/components/app/amount.tsx";
import { ChartContainer } from "@/components/ui/chart";
import { useFormat } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { amountTicks, monthStarts } from "./axis.ts";
import { TipBox } from "./chart-panel.tsx";

/** What an axis of amounts writes: round steps, with the cents only when they are needed. */
export function useAmountAxis(low: number, high: number) {
  const { axis, round, full } = useMoney();
  const ticks = amountTicks(low, high || 4);
  const step = ticks[1]! - ticks[0]!;
  const written = step < 0.999 ? full : step % 100 === 0 ? axis : round; // 12.3k is only right for whole hundreds
  return { ticks, domain: [ticks[0]!, ticks.at(-1)!], tickFormatter: (value: number) => written(value) };
}
/** And one of days. */
export function useDayAxis(points: readonly { day: string }[]) {
  const { dayShort, month } = useFormat();
  const months = monthStarts(points);
  return { ticks: months, interval: months ? ("equidistantPreserveStart" as const) : ("preserveEnd" as const), tickFormatter: (day: string) => (months ? month(day) : dayShort(day)) };
}

type Point = { day: string; amount: string };

/** One amount over time. The axis starts where the amounts are, so it is a line and not an area: filled, it would look like a part of something. */
export function AmountLine({ points, color, label, className }: { points: readonly Point[]; color: string; label: string; className?: string }) {
  const { dayLong } = useFormat();
  const { full } = useMoney();
  const data = points.map(({ day, amount }) => ({ day, amount, value: Number(amount) }));
  const values = data.map(({ value }) => value);
  const amounts = useAmountAxis(Math.min(...values), Math.max(...values));
  const days = useDayAxis(points);
  return (
    <ChartContainer config={{}} className={cn("aspect-auto h-56 w-full", className)}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={48} tickMargin={8} {...days} />
        <YAxis tickLine={false} axisLine={false} width={64} {...amounts} />
        <Tooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as Point | undefined;
            return active && point ? <TipBox title={dayLong(point.day)} rows={[{ label, value: full(point.amount), color }]} /> : null;
          }}
        />
        <Area
          dataKey="value"
          type="monotone"
          stroke={color}
          strokeWidth={2}
          fill={color}
          fillOpacity={amounts.ticks[0]! > 0 ? 0 : 0.1}
          dot={false}
          activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2, fill: color }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
