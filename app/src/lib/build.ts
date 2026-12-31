// Which build of the app drew this page, and whether another one has taken its place.
import { useSyncExternalStore } from "react";

/** The first one that the root layout says, the one whose code runs here. */
let mine: string | null = null;
export const setBuild = (build: string) => void (mine ??= build);
export const isMine = (build: string) => mine === null || build === mine;

let gone = false;
const listeners = new Set<() => void>();
export function appUpdated() {
  gone = true;
  for (const tell of listeners) tell();
}
const listen = (tell: () => void) => { listeners.add(tell); return () => void listeners.delete(tell); };

/** True once the app was updated after this page was opened. The shell then shows the sentence of `oldPage` with its button (WU-21, step 10). */
export const useUpdated = () => useSyncExternalStore(listen, () => gone, () => false);
