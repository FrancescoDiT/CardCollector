import type { z } from "zod";
import type { Progress } from "@/contracts/cards-in-common.ts";

type Filled = z.output<typeof Progress>;

/** With a card that the source counts and does not list yet, nobody knows what is missing. */
export const isComplete = ({ have, places, unknown }: Filled) => places > 0 && unknown === 0 && have >= places;

/** The part that is owned, from 0 to 1. It is 1 only for a complete set, and 0 only without a card: 299 out of 300 are not "100%". */
export function shareOf(progress: Filled): number {
  const { have, places } = progress;
  if (isComplete(progress)) return 1;
  if (have === 0 || places === 0) return 0;
  return Math.min(0.99, Math.max(0.01, Math.floor((have / places) * 100) / 100));
}
