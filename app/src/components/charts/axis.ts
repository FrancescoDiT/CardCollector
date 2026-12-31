// The two axes of a chart over time. Without React, so test/lib/axis.test.ts can try them.
import { daysFrom } from "@/lib/format.ts";

/**
 * Long histories are marked at the start of each month, so no month is written twice. Short ones choose their marks by themselves. The points can also be the weeks
 * of some years: then the mark is on the first one of the month.
 */
export function monthStarts(points: readonly { day: string }[]): string[] | undefined {
  const days = points.map(({ day }) => day);
  if (days.length === 0 || daysFrom(days[0]!, days.at(-1)!) < 120) return undefined;
  return days.filter((day, i) => (i === 0 ? day.endsWith("-01") : day.slice(0, 7) !== days[i - 1]!.slice(0, 7)));
}

/** Round amounts around the lowest and the highest one, never closer than a cent, with some air around a price that barely moves. */
export function amountTicks(low: number, high: number): number[] {
  const rough = Math.max(high - low, 0.04) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const steps = power >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10]; // 2.5 of a small power would need more decimals than the others
  const step = Math.max(0.01, steps.find((n) => n * power >= rough * 0.999)! * power);
  let from = Math.max(0, Math.floor(low / step + 1e-6));
  let to = Math.ceil(high / step - 1e-6);
  if (to - from < 3) {
    from = Math.max(0, from - 1);
    to += 1;
  }
  return Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toFixed(2)));
}
