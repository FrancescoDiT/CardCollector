"use client";
import type { ReactNode } from "react";
import { Amount, Delta, EstimateTag, LeftOut, PricesNote, TotalAmount, Trend, useMoney } from "@/components/app/amount.tsx";
import { Bone, WordBone } from "@/components/app/bones.tsx";
import type { OutputOf } from "@/contracts/core.ts";
import type { headline } from "@/contracts/analytics.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { Follows } from "./follows.tsx";

export type Head = OutputOf<typeof headline>;
type Stat = { label: string; value: ReactNode; hint?: string };

/** The page opens with one number, and with the sum that explains how it got there. */
export function Headline({ head: { period, copies, cards, value, start, change, added, removed, now, waitingFrom } }: { head: Head }) {
  const t = useT("analytics");
  const words = useT("common");
  const { integer, dayMedium } = useFormat();
  const { full } = useMoney();
  const today = period.to === period.today;
  const priced = value.priced > 0 || value.unpriced === 0;
  const base = dayMedium(period.base);
  const stats: Stat[] = [
    ...(change && priced ? [
      { label: t("headline.prices"), value: <Trend value={change.fromPrices} />, hint: t("headline.pricesHint", { date: base }) },
      { label: t("headline.cards"), value: <Amount value={change.fromCards} as="signed" />, hint: t("headline.cardsHint") },
    ] : []),
    { label: t("headline.added"), value: integer(added) },
    { label: t("headline.removed"), value: integer(removed) },
  ];
  return (
    <>
      {period.clipped && <p className="-mt-2 max-w-prose text-sm text-muted-foreground">{t("period.clipped", { date: dayMedium(period.first) })}</p>}
      <Frame stats={start && stats} priced={priced} title={today ? t("headline.now") : t("headline.on", { date: dayMedium(period.to) })}>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <TotalAmount total={value} counted className={cn("font-semibold tracking-tight", priced ? "text-5xl sm:text-6xl" : "text-4xl")} />
          {value.priced > 0 && <EstimateTag />}
        </div>
        {change && start && priced && (start.value.priced > 0 || start.copies === 0) && (
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
            <Amount value={change.amount} as="signed" className="font-medium text-foreground" />
            <Delta ratio={change.growth} className="font-medium" />
            <span>{t("headline.start", { value: full(start.value.value), date: base })}</span>
          </p>
        )}
        <p className="mt-1 text-sm text-muted-foreground">
          {words("copies", { n: copies })}, {words("differentCards", { n: cards })}
          {!today && (now.value.priced > 0 || now.value.unpriced === 0) && `. ${t("headline.today", { value: full(now.value.value) })}`}
        </p>
        <div className="mt-1 flex flex-col gap-1 empty:hidden">
          <LeftOut total={value} className="text-xs text-muted-foreground" />
          <PricesNote />
          <Follows from={waitingFrom} />
        </div>
      </Frame>
    </>
  );
}

function Frame({ title, stats, priced, children }: { title: ReactNode; stats: readonly Stat[] | null; priced: boolean; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-6 py-3 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-end">
      <div className="min-w-0 lg:max-w-md">
        <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
        {children}
      </div>
      {stats && (
        <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-5 border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8", priced ? "md:grid-cols-[1.3fr_1.3fr_1fr_1fr]" : "max-w-sm")}>
          {stats.map(({ label, value, hint }) => (
            <div key={label} className="flex min-w-0 flex-col">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{value}</dd>
              {hint && <dd className="mt-0.5 text-xs text-muted-foreground">{hint}</dd>}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function HeadlineBones() {
  const t = useT("analytics.headline");
  const stat = (label: string, chars: number, hint?: ReactNode) => ({ label, value: <WordBone chars={chars} />, hint });
  return (
    <Frame
      priced
      title={t("now")}
      stats={[stat(t("prices"), 8, <WordBone chars={24} />), stat(t("cards"), 8, t("cardsHint")), stat(t("added"), 3), stat(t("removed"), 3)] as Stat[]}
    >
      <div aria-hidden className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-5xl font-semibold tracking-tight sm:text-6xl"><WordBone chars={7} /></span>
        <Bone className="h-5 w-12 self-center rounded-full" />
      </div>
      <p className="mt-2 text-sm"><WordBone chars={34} /></p>
      <p className="mt-1 text-sm"><WordBone chars={26} /></p>
    </Frame>
  );
}
