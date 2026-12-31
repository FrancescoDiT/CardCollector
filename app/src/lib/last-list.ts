"use client";
// Where the person left the list of the cards, as long as the app is open. "Cards" in the navigation and "All cards" on the page of a card go back there.
import { useSyncExternalStore } from "react";
import { useGame } from "./game.ts";

/** The words of its address. */
let left = "";
const listeners = new Set<() => void>();
const listen = (tell: () => void) => { listeners.add(tell); return () => void listeners.delete(tell); };

export function leaveList(words: string) {
  if (words === left) return;
  left = words;
  for (const tell of listeners) tell();
}

/** The address of the list as it was left. The link adds the game chosen now, and with another game the list starts from its first page. */
export function useLastList() {
  const words = new URLSearchParams(useSyncExternalStore(listen, () => left, () => ""));
  if (words.get("game") !== useGame()) words.delete("page");
  words.delete("game");
  return words.size > 0 ? `/cards?${words}` : "/cards";
}
