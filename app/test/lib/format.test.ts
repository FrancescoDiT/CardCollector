import { expect, test } from "vitest";
import { daysFrom, formatIn } from "@/lib/format.ts";
import { moneyIn } from "@/lib/money.ts";

/** `Intl` puts spaces that do not break a line. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");
const AMOUNTS = ["0.00", "1.00", "999.00", "1000.00", "1234567.89", "-1000.50"];

test("amounts in the two languages and the two currencies", () => {
  const written = (language: "en" | "it", currency: "EUR" | "USD") => AMOUNTS.map((amount) => plain(moneyIn(language, currency).full(amount)));
  expect(written("en", "EUR")).toEqual(["€0.00", "€1.00", "€999.00", "€1,000.00", "€1,234,567.89", "-€1,000.50"]);
  expect(written("en", "USD")).toEqual(["$0.00", "$1.00", "$999.00", "$1,000.00", "$1,234,567.89", "-$1,000.50"]);
  expect(written("it", "EUR")).toEqual(["0,00 €", "1,00 €", "999,00 €", "1.000,00 €", "1.234.567,89 €", "-1.000,50 €"]);
  expect(written("it", "USD")).toEqual(["0,00 $", "1,00 $", "999,00 $", "1.000,00 $", "1.234.567,89 $", "-1.000,50 $"]);
});

test("an amount is not rounded on its way through a number", () => {
  expect(moneyIn("en", "EUR").full("90071992547409.93")).toBe("€90,071,992,547,409.93");
});

test("a change has its sign, and nothing has a minus before zero", () => {
  const { signed, full, round } = moneyIn("en", "EUR");
  expect(["12.00", "-12.00", "0.00", "-0.00"].map(signed)).toEqual(["+€12.00", "-€12.00", "€0.00", "€0.00"]);
  expect([full("-0.00"), round("-0.40"), round("999.50")]).toEqual(["€0.00", "€0", "€1,000"]);
});

test("the axis of a chart is short from ten thousand on", () => {
  expect(["0", "9999", "12345", "1500000"].map(moneyIn("en", "EUR").axis)).toEqual(["€0", "€9,999", "€12.3k", "€1.5m"]);
});

test("numbers and days", () => {
  const [en, it] = [formatIn("en"), formatIn("it")];
  expect([0, 1, 999, 1000, -1000].map(en.integer)).toEqual(["0", "1", "999", "1,000", "-1,000"]);
  expect([0, 1, 999, 1000, -1000].map(it.integer)).toEqual(["0", "1", "999", "1.000", "-1.000"]);
  expect([en.change(0.1234), en.change(0), it.change(-0.05), it.share(0.425)].map(plain)).toEqual(["+12.3%", "0%", "-5%", "43%"]);
  expect([en.dayLong("2026-12-08"), it.dayLong("2026-12-08"), it.dayShort("2026-01-01")]).toEqual(["8 December 2026", "8 dicembre 2026", "1 gen"]);
});

test("a moment is written in the time zone of the person, and a day never moves", () => {
  expect(formatIn("it").time("2026-12-24T23:30:00Z", "Europe/Rome")).toBe("00:30");
  expect(formatIn("it").moment("2026-12-24T23:30:00Z", "America/New_York")).toContain("24 dic 2026");
  expect(daysFrom("2026-03-28", "2026-03-30")).toBe(2); // the hour changes in between
});
