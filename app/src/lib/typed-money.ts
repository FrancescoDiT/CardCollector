// What a person types as an amount, and the little that the browser works out (rule 7 of docs/backend/02-contract-rules.md). An amount never becomes a number.
import type { z } from "zod";
import type { Currency, Money as MoneyShape } from "@/contracts/values.ts";
import type { Language } from "@/i18n/texts.ts";

type Money = z.output<typeof MoneyShape>;
type OneCurrency = z.output<typeof Currency>;

/** 12 and 12,5 and ,50 */
const PLAIN = /^(?<whole>\d*)(?:[.,](?<cents>\d{0,2}))?$/;
/** 1.200 and 1.200,50 and 1,200.5 */
const GROUPED = /^(?<whole>[1-9]\d{0,2}(?<group>[.,])\d{3}(?:\k<group>\d{3})*)(?:(?!\k<group>)[.,](?<cents>\d{0,2}))?$/;

/** "12,50", "12.5 €" and "1.200" as the contracts want them: "12.50", "12.50" and "1200.00". Null when it is not an amount, and also when nothing is typed. */
export function amountFrom(text: string): string | null {
  const typed = text.replace(/[\s€$]/g, "");
  if (!/\d/.test(typed)) return null;
  const { whole, cents = "" } = (PLAIN.exec(typed) ?? GROUPED.exec(typed))?.groups ?? {};
  if (whole === undefined) return null;
  const units = whole.replace(/[.,]/g, "").replace(/^0+(?=\d)/, "") || "0";
  return units.length > 10 ? null : `${units}.${cents.padEnd(2, "0")}`;
}

/** The text of a field for an amount: "12,50" for who reads Italian. */
export const amountText = (amount: string, language: Language) => (language === "it" ? amount.replace(".", ",") : amount);

const centsOf = (amount: string) => BigInt(amount.replace(".", ""));
function amountOf(cents: bigint): string {
  const digits = String(cents).padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** What some copies are worth: the price of one, times how many, in whole cents. */
export const timesCopies = (price: string, copies: number) => amountOf(centsOf(price) * BigInt(copies));

/** What different copies are worth together. */
export const worthOf = (rows: readonly { price: string; copies: number }[]) => amountOf(rows.reduce((sum, { price, copies }) => sum + centsOf(price) * BigInt(copies), 0n));

/** A price 10% lower or higher, to the nearest cent, for the two buttons of a price alert. */
export const tenPercent = (price: string, side: "below" | "above") => amountOf((centsOf(price) * (side === "below" ? 90n : 110n) + 50n) / 100n);

/** Whether a price is at a threshold or beyond it. Both are in the same currency. */
export const isPast = (price: string, side: "below" | "above", threshold: string) => (side === "below" ? centsOf(price) <= centsOf(threshold) : centsOf(price) >= centsOf(threshold));

// ---------- a field for an amount with a currency of its own ----------

/** What is in the field. The currency can be another one than that of the person: an amount stays in the one that it was typed in. */
export type Typed = { text: string; currency: OneCurrency };

/** The field of an amount that was saved, or an empty one. `currency` is the one of the person. */
export const typedFrom = (saved: Money | null, currency: OneCurrency, language: Language): Typed =>
  saved ? { text: amountText(saved.amount, language), currency: saved.currency } : { text: "", currency };

/** The same field with another text. One that was emptied starts again from the currency of the person. */
export const typedAgain = (field: Typed, text: string, currency: OneCurrency): Typed => ({ text, currency: text.trim() ? field.currency : currency });

/** The amount in the field. Null when it is empty, and when it is not an amount. */
export function moneyFrom({ text, currency }: Typed): Money | null {
  const amount = amountFrom(text);
  return amount === null ? null : { amount, currency };
}
