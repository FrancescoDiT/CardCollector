import { expect, test } from "vitest";
import { Amount, Money } from "@/contracts/values.ts";
import { amountFrom, amountText, isPast, moneyFrom, tenPercent, timesCopies, typedAgain, typedFrom } from "@/lib/typed-money.ts";

test.each([
  ["12,50", "12.50"], ["12.5", "12.50"], ["12", "12.00"], ["12,", "12.00"], [",5", "0.50"], ["0,00", "0.00"], ["007", "7.00"],
  ["1.200", "1200.00"], ["1.200,00", "1200.00"], ["1,200.5", "1200.50"], ["1.234.567,89", "1234567.89"], ["€ 3,50", "3.50"], ["1 200,50", "1200.50"], ["9999999999", "9999999999.00"],
])("%s is an amount", (text, amount) => {
  expect(amountFrom(text)).toBe(amount);
  expect(Money.safeParse({ amount, currency: "EUR" }).success).toBe(true);
});

test.each(["", " ", ",", "€", "abc", "-3", "1,234567", "12,345,6", "1.200.00", "1.20,50", "12.345.67", "10000000000", "1e3"])("%s is not one", (text) => expect(amountFrom(text)).toBeNull());

test("what the field shows is read back as it was", () => {
  for (const amount of ["12.50", "0.05", "1200.00"]) for (const language of ["it", "en"] as const) expect(amountFrom(amountText(amount, language))).toBe(amount);
  expect(amountText("12.50", "it")).toBe("12,50");
});

test("the price of more copies is exact to the cent", () => {
  expect(timesCopies("0.07", 3)).toBe("0.21");
  expect(timesCopies("0.01", 9)).toBe("0.09");
  expect(timesCopies("1.10", 3)).toBe("3.30");
  expect(timesCopies("0.00", 5)).toBe("0.00");
  expect(timesCopies("9999999999.99", 9999)).toBe("99989999999900.01");
  expect(Amount.safeParse(timesCopies("99999.99", 9999)).success).toBe(true);
});

test("10% below and above a price, to the nearest cent", () => {
  expect([tenPercent("12.00", "below"), tenPercent("12.00", "above")]).toEqual(["10.80", "13.20"]);
  expect([tenPercent("0.05", "below"), tenPercent("0.05", "above")]).toEqual(["0.05", "0.06"]);
  expect(tenPercent("349.06", "below")).toBe("314.15");
});

test("a price is at its threshold also when the two are the same", () => {
  expect([isPast("10.80", "below", "10.80"), isPast("10.81", "below", "10.80"), isPast("9.99", "below", "10.80")]).toEqual([true, false, true]);
  expect([isPast("10.80", "above", "10.80"), isPast("9.99", "above", "10.80"), isPast("100.00", "above", "10.80")]).toEqual([true, false, true]);
});

test("an amount keeps the currency that it was typed in, until the field is emptied", () => {
  const saved = typedFrom({ amount: "20.00", currency: "USD" }, "EUR", "it");
  expect(saved).toEqual({ text: "20,00", currency: "USD" });
  expect(moneyFrom(typedAgain(saved, "21,5", "EUR"))).toEqual({ amount: "21.50", currency: "USD" });
  const emptied = typedAgain(saved, " ", "EUR");
  expect(moneyFrom(emptied)).toBeNull();
  expect(moneyFrom(typedAgain(emptied, "7", "EUR"))).toEqual({ amount: "7.00", currency: "EUR" });
});
