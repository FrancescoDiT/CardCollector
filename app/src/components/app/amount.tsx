"use client";
// Every amount of the app is written here, in the browser: `hideValues` covers it at once, without asking the page again.
// An amount arrives from the server as text, already in the currency of the person.
import { useState } from "react";
import type { z } from "zod";
import CountUp from "@/components/bits/CountUp";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Currency, Total } from "@/contracts/values.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { daysFrom } from "@/lib/format.ts";
import { moneyIn } from "@/lib/money.ts";
import { cn } from "@/lib/utils.ts";
import { useFrame } from "./frame.tsx";

const COVERED = "•••";
const covered = () => COVERED;

/** How the amounts are written now, for what is not an element: the axis of a chart, a sentence with an amount inside. When the values are hidden each one gives the dots. Without `of` in the currency of the person. */
export function useMoney(of?: z.output<typeof Currency>) {
  const { settings: { currency, hideValues: hidden } } = useFrame();
  const money = moneyIn(useLanguage(), of ?? currency);
  return hidden ? { hidden, full: covered, round: covered, axis: covered, signed: covered } : { hidden, ...money };
}

/** `<Amount value="12.50" />`. `as="signed"` for a change, `as="round"` where the cents do not matter. */
export function Amount({ value, as = "full", className }: { value: string; as?: "full" | "round" | "signed"; className?: string }) {
  const t = useT("common");
  const money = useMoney();
  return (
    <span className={cn("tabular-nums", className)}>
      {money.hidden ? <><span aria-hidden>{COVERED}</span><span className="sr-only">{t("values.hidden")}</span></> : money[as](value)}
    </span>
  );
}

/** A change with an arrow and a colour, for an amount that went up or down by itself. One that the person made, like a purchase, is an `Amount as="signed"`. */
export function Trend({ value, className }: { value: string; className?: string }) {
  const { hidden } = useMoney();
  const amount = Number(value);
  if (hidden) return <Amount value={value} className={className} />;
  return (
    <span className={cn("inline-flex items-baseline gap-1.5", amount !== 0 && (amount > 0 ? "text-positive" : "text-negative"), className)}>
      <span aria-hidden className="text-[0.6em]">{amount === 0 ? "=" : amount > 0 ? "▲" : "▼"}</span>
      <Amount value={value} as="signed" />
    </span>
  );
}

/** A price, or "no price" when there is none. A price that is missing is never shown as zero. */
export function Price({ value, className }: { value: string | null; className?: string }) {
  const t = useT("common");
  if (value !== null) return <Amount value={value} className={className} />;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className={cn("text-muted-foreground", className)} />}>{t("price.none")}</TooltipTrigger>
      <TooltipContent className="max-w-64">{t("price.noneHint")}</TooltipContent>
    </Tooltip>
  );
}

type Sum = z.output<typeof Total>;
/** False when a total has copies and none of them has a price: then there is no amount to show. */
const hasValue = ({ priced, unpriced }: Sum) => priced > 0 || unpriced === 0;

/** A total, or "no price". Next to it, or below, goes `<LeftOut total={total} />`. `counted` counts up to a new amount, for the main number of a page. */
export function TotalAmount({ total, as, counted = false, className }: { total: Sum; as?: "full" | "round"; counted?: boolean; className?: string }) {
  if (!hasValue(total)) return <Price value={null} className={className} />;
  return counted ? <CountedAmount value={total.value} className={className} /> : <Amount value={total.value} as={as} className={className} />;
}
/** How many copies a total leaves out, or nothing. */
export function LeftOut({ total: { unpriced }, className }: { total: Sum; className?: string }) {
  const t = useT("common");
  return unpriced > 0 ? <span className={className}>{t("price.leftOut", { n: unpriced })}</span> : null;
}

/** The main amount of a page. It opens on the real amount, never on a zero, and counts to a new one when the person has the animated numbers. */
export function CountedAmount({ value, className }: { value: string; className?: string }) {
  const { settings: { animatedNumbers, currency } } = useFrame();
  const language = useLanguage();
  const money = useMoney();
  // The counter has only whole units. A small amount keeps its cents, or 0.40 would be 0.
  if (money.hidden || !animatedNumbers || Number(value) < 100) return <Amount value={value} className={className} />;
  return (
    <span className={cn("whitespace-nowrap", className)}>
      <span className="sr-only">{money.full(value)}</span>
      <span aria-hidden><Counter key={`${language} ${currency}`} to={Math.round(Number(value))} written={money.round("1000")} /></span>
    </span>
  );
}
/** `written` is how one thousand looks: the sign of the currency before or after it, and what separates the thousands. */
function Counter({ to, written }: { to: number; written: string }) {
  const [from] = useState(to);
  const [, prefix, separator, suffix] = /^(.*)1(.?)000(.*)$/.exec(written)!;
  return <CountUp from={from} to={to} duration={0.9} prefix={prefix} separator={separator} suffix={suffix} />;
}

/** Marks an amount that comes from the trend of every language and condition. Once for each page. */
export function EstimateTag({ className }: { className?: string }) {
  const t = useT("common");
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        className={cn("inline-flex h-5 items-center rounded-full border border-dashed border-muted-foreground/50 px-2 text-[11px] text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}
      >
        {t("price.estimate")}
      </TooltipTrigger>
      <TooltipContent className="max-w-72">{t("price.estimateHint")}</TooltipContent>
    </Tooltip>
  );
}

/** A change as a part of what there was, 0.12 is +12%. The arrow says the direction to who does not see the colour. */
export function Delta({ ratio, className }: { ratio: number | null; className?: string }) {
  const { change } = useFormat();
  if (ratio === null) return null;
  const flat = Math.abs(ratio) < 0.0005; // it is written 0%
  return (
    <span className={cn("inline-flex items-center gap-1 tabular-nums", flat ? "text-muted-foreground" : ratio > 0 ? "text-positive" : "text-negative", className)}>
      <span aria-hidden>{flat ? "=" : ratio > 0 ? "▲" : "▼"}</span>
      {change(ratio)}
    </span>
  );
}

/** One line for every page with amounts: the day of the prices, when it is before yesterday, and the day of the rate, when they are in dollars. Otherwise nothing. */
export function PricesNote({ className }: { className?: string }) {
  const { pricesDay, rateOn, today } = useFrame();
  const t = useT("common");
  const { dayLong } = useFormat();
  const lines = [
    pricesDay !== null && daysFrom(pricesDay, today) > 1 && t("price.ofDay", { day: dayLong(pricesDay) }),
    rateOn !== null && t("price.rateOf", { day: dayLong(rateOn) }),
  ].filter(Boolean);
  return lines.length > 0 ? <p className={cn("text-xs text-muted-foreground", className)}>{lines.join(" ")}</p> : null;
}
