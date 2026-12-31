"use client";
import type { ReactNode } from "react";
import { Delta, EstimateTag, LeftOut, PricesNote, TotalAmount, useMoney } from "@/components/app/amount.tsx";
import { Bone, ChartBones, WordBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Failed } from "@/components/app/later.tsx";
import { GAME_COLOR } from "@/components/app/marks.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { ChartPanel } from "@/components/charts/chart-panel.tsx";
import { RangePicker } from "@/components/charts/range-picker.tsx";
import { ValueChart } from "@/components/charts/value-chart.tsx";
import { value } from "@/contracts/overview.ts";
import { ChartFollows } from "@/features/copies/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { useDays } from "./use-days.ts";

/** What there is to show, with the numbers beside it. The hints are under the numbers. */
function Body({ stats, children }: { stats: readonly { label: string; value: ReactNode; hint: ReactNode }[]; children: ReactNode }) {
  return (
    <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(8rem,13rem)]">
      <div className="flex min-w-0 flex-col">{children}</div>
      <dl className="grid grid-cols-3 gap-4 border-t pt-4 lg:grid-cols-1 lg:content-start lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="mt-0.5 text-2xl font-semibold">{stat.value}</dd>
            <dd className="text-xs text-muted-foreground">{stat.hint}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The value of today with its chart, and what was added in the period. */
export function ValueBlock({ drawn }: { drawn: Drawn<typeof value> }) {
  const t = useT("home");
  const words = useT("common");
  const { integer, dayMedium } = useFormat();
  const { full } = useMoney();
  const { game } = drawn.input;
  const [days, choose] = useDays();
  const { data, error, old, again } = useLive(value, { game, days }, drawn);
  const { value: total, copies, cards, free, inCollections, added, base, clipped, growth, points, waitingFrom } = data ?? drawn.data;

  const priced = total.priced > 0;
  const chart = priced && points.length > 1;
  const since = clipped ? words("range.since", { date: dayMedium(base) }) : t("total.inRange", { range: words(`range.${days}`) });
  const table = {
    head: [t("total.day"), words("value")],
    rows: points.toReversed().map((point) => [dayMedium(point.day), point.value === null ? words("price.none") : full(point.value)]),
  };
  return (
    <ChartPanel title={t("total.title")} action={<RangePicker value={days} onChange={choose} />} table={chart && !error ? table : null} bodyClassName="flex flex-col">
      {error ? <Failed code={error.code} again={again} /> : (
        <div data-old={old || undefined} aria-busy={old || undefined} className="later flex flex-1 flex-col">
          <Body
            stats={[
              { label: t("stat.added"), value: integer(added), hint: since },
              { label: t("stat.copies"), value: integer(copies), hint: words("differentCards", { n: cards }) },
              { label: t("stat.free"), value: integer(free), hint: t("stat.inCollections", { n: integer(inCollections) }) },
            ]}
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <TotalAmount total={total} counted className={priced || copies === 0 ? "text-5xl font-semibold tracking-tight" : "text-4xl font-semibold tracking-tight"} />
              {chart && growth !== null && <span className="text-sm text-muted-foreground"><Delta ratio={growth} className="font-medium" /> {since}</span>}
              {priced && <EstimateTag />}
            </div>
            {chart ? (
              // It fills the height left by the panel beside it.
              <div className="relative mt-5 min-h-64 flex-1">
                <ValueChart
                  points={points.map((point) => ({ day: point.day, values: [point.value] }))}
                  lines={[{ label: words("value"), color: game ? GAME_COLOR[game] : "var(--primary)" }]}
                  className="absolute inset-0 h-full"
                />
              </div>
            ) : points.length === 1 && <p className="mt-5 flex min-h-24 flex-1 items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("total.first", { date: dayMedium(base) })}</p>}
          </Body>
        </div>
      )}
      <div className="mt-4 flex flex-col gap-1 empty:hidden">
        <LeftOut total={total} className="text-xs text-muted-foreground" />
        <PricesNote />
        <ChartFollows from={waitingFrom} again={again} />
      </div>
    </ChartPanel>
  );
}

export function ValueBones() {
  const t = useT("home");
  const { settings: { defaultRange } } = useFrame();
  const stat = (label: string) => ({ label, value: <WordBone chars={3} />, hint: <WordBone chars={12} /> });
  return (
    <Panel title={t("total.title")} action={<RangePicker value={defaultRange} onChange={() => undefined} />} bodyClassName="flex flex-col">
      <Body stats={[stat(t("stat.added")), stat(t("stat.copies")), stat(t("stat.free"))]}>
        <div aria-hidden className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-5xl font-semibold tracking-tight"><WordBone chars={6} /></span>
          <span className="text-sm"><WordBone chars={16} /></span>
          <Bone className="h-5 w-12 rounded-full" />
        </div>
        <div className="relative mt-5 min-h-64 flex-1"><ChartBones height={256} className="absolute inset-0 h-full!" /></div>
      </Body>
    </Panel>
  );
}
