// The days of a period and the evenings of the chart, without the database (WU-51, steps 2, 5 and 6).
import { expect, test } from "vitest";
import { growthOf, ratioOf } from "@/server/analytics/cents.ts";
import { eveningsOf, valueIn, type Moved, type Saved } from "@/server/analytics/evenings.ts";
import { canCompare, columnsOf, eachDay, eveningsShown, periodOf } from "@/server/analytics/period.ts";

const TODAY = "2026-12-24";

test("the last days, with the evening before them", () => {
  expect(periodOf({ days: 30 }, TODAY, "2024-01-01")).toEqual({ first: "2024-01-01", from: "2026-11-25", to: TODAY, base: "2026-11-24", today: TODAY, clipped: false });
  expect(periodOf({ days: 7 }, TODAY, "2024-01-01")).toMatchObject({ from: "2026-12-18", base: "2026-12-17" });
});

test("a history shorter than the period, and one that starts today", () => {
  expect(periodOf({ days: 30 }, TODAY, "2026-12-10")).toMatchObject({ from: "2026-12-10", base: "2026-12-10", to: TODAY, clipped: true });
  // Exactly thirty evenings: nothing is cut, but there is none before
  expect(periodOf({ days: 30 }, TODAY, "2026-11-25")).toMatchObject({ from: "2026-11-25", base: "2026-11-25", clipped: false });
  const firstDay = periodOf({ days: 365 }, TODAY, TODAY);
  expect(firstDay).toMatchObject({ first: TODAY, from: TODAY, to: TODAY, base: TODAY, clipped: true });
  expect(canCompare(firstDay)).toBe(false);
});

test("days chosen by hand: swapped, before the history, after today, one only", () => {
  const first = "2026-01-10";
  const inOrder = periodOf({ from: "2026-03-01", to: "2026-04-01" }, TODAY, first);
  expect(inOrder).toMatchObject({ from: "2026-03-01", to: "2026-04-01", base: "2026-02-28", clipped: false });
  expect(periodOf({ from: "2026-04-01", to: "2026-03-01" }, TODAY, first)).toEqual(inOrder);
  expect(periodOf({ from: "2020-01-01", to: "2020-02-01" }, TODAY, first)).toMatchObject({ from: first, to: first, base: first, clipped: true });
  expect(periodOf({ from: "2027-01-01", to: "2028-01-01" }, TODAY, first)).toMatchObject({ from: TODAY, to: TODAY, base: "2026-12-23", clipped: false });
  expect(canCompare(periodOf({ from: "2026-05-05", to: "2026-05-05" }, TODAY, first))).toBe(true);
});

test("the days when the hour changes are days like the others", () => {
  expect(eachDay("2026-03-28", "2026-03-31")).toEqual(["2026-03-28", "2026-03-29", "2026-03-30", "2026-03-31"]);
  expect(eachDay("2026-10-24", "2026-10-26")).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
  expect(periodOf({ days: 7 }, "2026-03-31", "2020-01-01")).toMatchObject({ from: "2026-03-25", base: "2026-03-24" });
  expect(eachDay("2026-01-02", "2026-01-01")).toEqual([]);
});

test("a point for each day up to 400, then one for each Sunday and the two ends", () => {
  expect(eveningsShown({ base: "2025-11-19", to: TODAY })).toHaveLength(401);
  const weeks = eveningsShown({ base: "2025-11-18", to: TODAY });
  expect(weeks[0]).toBe("2025-11-18");
  expect(weeks.at(-1)).toBe(TODAY);
  for (const day of weeks.slice(1, -1)) expect(new Date(day).getUTCDay()).toBe(0);
  expect(eveningsShown({ base: "2011-12-24", to: TODAY })).toHaveLength(785);
  expect(eveningsShown({ base: TODAY, to: TODAY })).toEqual([TODAY]);
});

test("the columns: days up to 31, weeks from Monday up to 210 days, then months, the empty ones too", () => {
  const days = columnsOf({ base: "2026-11-23", to: TODAY });
  expect([days.unit, days.columns.length, days.columns[0]]).toEqual(["day", 31, { from: "2026-11-24", to: "2026-11-24" }]);
  const weeks = columnsOf({ base: "2026-11-22", to: TODAY });
  expect(weeks).toEqual({ unit: "week", columns: [
    { from: "2026-11-23", to: "2026-11-29" }, { from: "2026-11-30", to: "2026-12-06" }, { from: "2026-12-07", to: "2026-12-13" }, { from: "2026-12-14", to: "2026-12-20" }, { from: "2026-12-21", to: TODAY },
  ] });
  // From a Thursday to a Wednesday: 210 days touch 31 weeks
  const most = columnsOf({ base: "2026-05-27", to: "2026-12-23" });
  expect([most.unit, most.columns.length, most.columns[0]]).toEqual(["week", 31, { from: "2026-05-28", to: "2026-05-31" }]);
  const months = columnsOf({ base: "2026-05-26", to: "2026-12-23" });
  expect([months.unit, months.columns.length, months.columns[0], months.columns.at(-1)]).toEqual(["month", 8, { from: "2026-05-27", to: "2026-05-31" }, { from: "2026-12-01", to: "2026-12-23" }]);
  expect(columnsOf({ base: TODAY, to: TODAY })).toEqual({ unit: "day", columns: [] });
});

test("a ratio needs a start, and a growth of ten times has none", () => {
  expect([ratioOf(50, 200), ratioOf(50, 0), ratioOf(5000, 1)]).toEqual([0.25, null, 5000]);
  expect([growthOf(999, 100), growthOf(1000, 100), growthOf(-100, 100), growthOf(5, 0)]).toEqual([9.99, null, -1, null]);
});

// ---------- the evenings ----------

const [ONE, TWO, THREE, FOUR] = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"] as const;
const evenings = (saved: Saved[], moved: Moved[], waitingFrom: string | null, start: string = ONE) =>
  [...eveningsOf({ start, to: FOUR, games: ["magic"], saved, moved, waitingFrom }).values()].map(({ magic }) => (magic!.owned ? magic!.cents : "none"));
const magic = (day: string, cents: number | null): Saved => ({ game: "magic", day, cents });

test("a computed evening without a row had no copies", () => {
  expect(evenings([magic(TWO, 500), magic(THREE, null)], [], null)).toEqual(["none", 500, null, "none"]);
});

test("an evening that waits takes the one before, or nothing is known yet", () => {
  const owned = { game: "magic", day: ONE, delta: 1 } as const;
  expect(evenings([magic(ONE, 500)], [owned], TWO)).toEqual([500, 500, 500, 500]);
  expect(evenings([magic(ONE, 500)], [owned, { game: "magic", day: THREE, delta: -1 }], TWO)).toEqual([500, 500, "none", "none"]);
  expect(evenings([], [{ game: "magic", day: THREE, delta: 1 }], TWO)).toEqual(["none", "none", null, null]);
  // The rows that are still there stay
  expect(evenings([magic(ONE, 500), magic(THREE, 700)], [owned], TWO)).toEqual([500, 500, 700, 700]);
  // Sold and bought again: the evening before had no copies, so the old value does not come back
  expect(evenings([magic(ONE, 500)], [owned, { game: "magic", day: TWO, delta: -1 }, { game: "magic", day: THREE, delta: 2 }], TWO)).toEqual([500, "none", null, null]);
  // Copies of before the first evening
  expect(evenings([magic(TWO, 500)], [{ game: "magic", day: "2020-01-01", delta: 1 }], THREE, TWO)).toEqual([500, 500, 500]);
});

test("some games together, in euro first and rounded once", () => {
  const [none, five, unknown] = [{ owned: false, cents: 0 }, { owned: true, cents: 500 }, { owned: true, cents: null }];
  expect(valueIn([none, none], "1.00000000")).toBe("0.00");
  expect(valueIn([none, five, unknown], "1.10000000")).toBe("5.50");
  expect(valueIn([none, unknown], "1.10000000")).toBeNull();
  expect(valueIn([five], null)).toBeNull();
  // 0.33 + 0.33 at 1.5151 is 0.999966, and each one alone 0.499983
  expect([valueIn([{ owned: true, cents: 33 }, { owned: true, cents: 33 }], "1.51510000"), valueIn([{ owned: true, cents: 33 }], "1.51510000")]).toEqual(["1.00", "0.50"]);
  // Half a cent goes up as in PostgreSQL, also for the numbers that JavaScript cannot write
  expect(valueIn([{ owned: true, cents: 100 }], "1.00500000")).toBe("1.01");
  expect(valueIn([{ owned: true, cents: 1 }], "0.10000000")).toBe("0.00");
  expect(valueIn([{ owned: true, cents: 999_999_999_999 }], "1.23456789")).toBe("12345678899.99");
});
