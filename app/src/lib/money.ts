// How an amount is written. It arrives as text, already in the currency of the person, and never becomes a number: `Intl` reads the text.
// Screens use it through components/app/amount.tsx, which also covers the amounts when the values are hidden.
import type { z } from "zod";
import type { Currency } from "@/contracts/values.ts";
import type { Language } from "@/i18n/texts.ts";
import { localeOf } from "./format.ts";

type Money = z.output<typeof Currency>;

function moneyOf(language: Language, currency: Money) {
  const written = (options: Intl.NumberFormatOptions) => {
    const format = new Intl.NumberFormat(localeOf(language), {
      style: "currency", currency, currencyDisplay: "narrowSymbol", useGrouping: "always", signDisplay: "negative", ...options, // "negative" writes no minus before a zero
    });
    return (amount: string | number) => format.format(amount as `${number}`);
  };
  const round = written({ maximumFractionDigits: 0 });
  const compact = written({ notation: "compact", maximumFractionDigits: 1 });
  return {
    /** 1,234.56 */
    full: written({}),
    /** 1,235 */
    round,
    /** For the axis of a chart: 12.3k */
    axis: (amount: string | number) => (Math.abs(Number(amount)) < 10_000 ? round : compact)(amount),
    /** With its sign, for a change: +12.00 */
    signed: written({ signDisplay: "exceptZero" }),
  };
}

const moneys = new Map<string, ReturnType<typeof moneyOf>>();
export function moneyIn(language: Language, currency: Money) {
  const key = `${language} ${currency}`;
  const money = moneys.get(key) ?? moneyOf(language, currency);
  moneys.set(key, money);
  return money;
}
