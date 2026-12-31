import { expect, test } from "vitest";
import { amountTicks, monthStarts } from "@/components/charts/axis.ts";

test("an axis of amounts has round steps around the amounts, never closer than a cent", () => {
  expect(amountTicks(57.21, 107.37)).toEqual([40, 60, 80, 100, 120]);
  expect(amountTicks(3.9, 5.6)).toEqual([3.5, 4, 4.5, 5, 5.5, 6]);
  expect(amountTicks(1210, 1955)).toEqual([1200, 1400, 1600, 1800, 2000]);
  expect(amountTicks(0, 4)).toEqual([0, 1, 2, 3, 4]);
});

test("a price that does not move has some air around it, and one of some cents does not go below zero", () => {
  expect(amountTicks(12.5, 12.5)).toEqual([12.49, 12.5, 12.51]);
  expect(amountTicks(0.02, 0.02)).toEqual([0.01, 0.02, 0.03]);
  expect(amountTicks(0.01, 0.03)[0]).toBe(0);
});

test("a long history is marked at the start of each month, also with one point for each week", () => {
  const every = (step: number, count: number) => Array.from({ length: count }, (_, i) => ({ day: new Date(Date.UTC(2026, 0, 15) + i * step * 86_400_000).toISOString().slice(0, 10) }));
  expect(monthStarts(every(1, 90))).toBeUndefined();
  expect(monthStarts(every(1, 130))).toEqual(["2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01"]);
  expect(monthStarts(every(7, 20))).toEqual(["2026-02-05", "2026-03-05", "2026-04-02", "2026-05-07"]);
  expect(monthStarts([])).toBeUndefined();
});
