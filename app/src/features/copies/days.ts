import { FIRST_DAY } from "@/contracts/values.ts";

/** The day that a person gives to a copy. Null is today, which is a choice and not a date: a page can stay open over the night. Empty while a date is half typed. */
export type ChosenDay = string | null;

export const dayBefore = (today: string, days: number) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);

/** Why the day cannot be. The server refuses the same ones. */
export function dayProblem(day: ChosenDay, today: string): "empty" | "future" | "early" | null {
  if (day === null) return null;
  if (day === "") return "empty";
  if (day > today) return "future";
  return day < FIRST_DAY ? "early" : null;
}

/** A day before today that can be used. */
export const isPast = (day: ChosenDay, today: string): day is string => day !== null && day !== today && dayProblem(day, today) === null;
