import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Days } from "@/components/charts/range-picker.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { useAddress } from "@/lib/back.ts";
import { useGame } from "@/lib/game.ts";
import { daysIn } from "./days.ts";

const inWords = (words: URLSearchParams) => daysIn({ days: words.getAll("days") });

/** The period that the person has chosen. The address follows it, and it follows the address after Back. */
export function useDays() {
  const { settings: { defaultRange } } = useFrame();
  const path = usePathname();
  const game = useGame();
  const address = useSearchParams();
  const [chosen, choose] = useState<Days | null>(() => inWords(address));
  useEffect(() => {
    const back = () => { if (location.pathname === path) choose(inWords(new URLSearchParams(location.search))); };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [path]);
  useAddress(new URLSearchParams({ ...(chosen && { days: String(chosen) }), ...(game && { game }) }).toString());
  return [chosen ?? defaultRange, choose] as const;
}
