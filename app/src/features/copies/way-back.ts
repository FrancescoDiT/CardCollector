"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useGame, withGame } from "@/lib/game.ts";

export const WISHES = "/wishlist";

let followed = false;
/** For the press on a link that opens the form of a wish: `<AppLink href={`/cards/add?wish=${wishId}`} onClick={followWish}>`. */
export const followWish = () => { followed = true; };

/**
 * Leaves the form of a wish: to the page from where it was opened, or to the wishlist when its address was opened directly. There Back would leave the app. The
 * mark is in this step of the history of the browser, so a reload does not lose it.
 */
export function useWayBack() {
  const router = useRouter();
  const game = useGame();
  const left = useRef(false);
  useEffect(() => {
    if (followed) history.replaceState({ ...history.state, followed }, "");
    followed = false;
  }, []);
  return () => {
    if (left.current) return; // the page stays for a moment, and a second press would go back twice
    left.current = true;
    if ((history.state as { followed?: boolean } | null)?.followed) router.back();
    else router.replace(withGame(WISHES, game));
  };
}
