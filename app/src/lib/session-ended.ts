// A press that finds the session ended opens a small window over the page (components/app/session-window.tsx). What the browser asks by itself does not.
import { useSyncExternalStore } from "react";

let asked = false;
const listeners = new Set<() => void>();
function set(now: boolean) {
  asked = now;
  for (const tell of listeners) tell();
}
const listen = (tell: () => void) => { listeners.add(tell); return () => void listeners.delete(tell); };

export const askToSignIn = () => set(true);
export const stopAsking = () => set(false);
export const useSignInAsked = () => useSyncExternalStore(listen, () => asked, () => false);
