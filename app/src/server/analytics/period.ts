// The days of a period, without the database (WU-51, step 2). Every block of the analytics and of the overview asks here with the same three values, so they all compare with
// the same evening.
import "server-only";
import type { z } from "zod";
import type { Period, PeriodShown } from "@/contracts/analytics.ts";
import { daysFrom } from "@/jobs/prices/days.ts";

export type Days = z.output<typeof PeriodShown>;

/** `first` is the first evening of the person. Days outside the history are moved inside it, and two days in the wrong order are put right. */
export function periodOf(asked: z.output<typeof Period>, today: string, first: string): Days {
  const [start, end] = "days" in asked ? [daysFrom(today, 1 - asked.days), today] : asked.from <= asked.to ? [asked.from, asked.to] : [asked.to, asked.from];
  const inside = (day: string) => (day < first ? first : day > today ? today : day);
  const [from, to] = [inside(start), inside(end)];
  return { first, from, to, base: from > first ? daysFrom(from, -1) : first, today, clipped: start < first };
}

/** With one evening only there is nothing to compare. */
export const canCompare = ({ base, to }: Pick<Days, "base" | "to">) => base < to;

/** Every day from one to the other, both included. None when the first is after the last. */
export function eachDay(from: string, to: string): string[] {
  const days = [];
  for (let day = from; day <= to; day = daysFrom(day, 1)) days.push(day);
  return days;
}

/** Up to this many days a chart has a point for each one. */
const MOST_DAYS = 400;

/** The evenings that a chart shows, from `base` on: all of them, or the Sundays of a long period and always the two ends. */
export function eveningsShown({ base, to }: Pick<Days, "base" | "to">): string[] {
  const days = eachDay(base, to);
  return days.length - 1 <= MOST_DAYS ? days : days.filter((day) => day === base || day === to || new Date(day).getUTCDay() === 0);
}

type Column = { from: string; to: string };

const COLUMNS = 31;
const firstOf = {
  day: (day: string) => day,
  week: (day: string) => daysFrom(day, -((new Date(day).getUTCDay() + 6) % 7)),
  month: (day: string) => day.slice(0, 7),
};

/** The columns of what came in: days up to 31, then weeks from Monday, then months. They start on the day after `base`, so the first and the last can be shorter. */
export function columnsOf({ base, to }: Pick<Days, "base" | "to">): { unit: keyof typeof firstOf; columns: Column[] } {
  const days = eachDay(daysFrom(base, 1), to);
  const unit = days.length <= COLUMNS ? "day" : days.length <= (COLUMNS - 1) * 7 ? "week" : "month";
  const columns = [...Map.groupBy(days, firstOf[unit]).values()].map((inside) => ({ from: inside[0]!, to: inside.at(-1)! }));
  return { unit, columns };
}
