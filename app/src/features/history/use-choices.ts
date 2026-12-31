import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAddress } from "@/lib/back.ts";
import { useGame } from "@/lib/game.ts";
import { addressOf, choicesIn, type Choices } from "./choices.ts";

const inWords = (words: URLSearchParams) => choicesIn(Object.fromEntries(words));

/** The choices of the screen. The address follows them, and they follow the address when the person changes the game or presses Back. */
export function useChoices() {
  const address = useSearchParams();
  const path = usePathname();
  const game = useGame();
  const [choices, setChoices] = useState(() => inWords(address));
  const [of, setOf] = useState(game);
  if (of !== game) {
    setOf(game);
    setChoices(inWords(address));
  }
  useEffect(() => {
    const back = () => { if (location.pathname === path) setChoices(inWords(new URLSearchParams(location.search))); };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [path]);
  useAddress(addressOf(game, choices));
  /** Another filter starts again from the first page. */
  const change = (some: Partial<Choices>) => setChoices((now) => ({ ...now, pages: 1, ...some }));
  return { game, choices, change };
}
