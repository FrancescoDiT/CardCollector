import { useFrame } from "@/components/app/frame.tsx";
import { dayPrices } from "@/contracts/copies.ts";
import { useLive } from "@/lib/live.tsx";
import { isPast, type ChosenDay } from "./days.ts";

/**
 * What a version of a card was worth on a past day: `asking` until the answer to this day is there, `unknown` when no price of that time is saved, and nothing
 * for today or after a failure. `day` can be some days earlier than the chosen one.
 */
export function useDayPrice(printingId: string | null, variantId: string | undefined, day: ChosenDay): { price: string; day: string } | "asking" | "unknown" | null {
  const { today } = useFrame();
  const { data, old, error } = useLive(dayPrices, printingId !== null && isPast(day, today) ? { printingId, day } : null);
  if (printingId === null || !isPast(day, today) || error) return null;
  if (!data || old) return "asking";
  const found = data.prices.find((one) => one.variantId === variantId);
  return found?.price && found.day ? { price: found.price, day: found.day } : "unknown";
}
