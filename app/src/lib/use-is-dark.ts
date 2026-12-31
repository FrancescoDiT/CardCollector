import { useSyncExternalStore } from "react";

const SYSTEM = "(prefers-color-scheme: dark)";

function isDark() {
  const { mode } = document.documentElement.dataset;
  return mode === "dark" || (mode === "system" && matchMedia(SYSTEM).matches);
}

function listen(tell: () => void) {
  const system = matchMedia(SYSTEM);
  const page = new MutationObserver(tell);
  system.addEventListener("change", tell);
  page.observe(document.documentElement, { attributeFilter: ["data-mode"] });
  return () => {
    system.removeEventListener("change", tell);
    page.disconnect();
  };
}

/** Whether the page is dark right now, for what is drawn by a program and not by the style sheet. The server cannot know it, and says no. */
export const useIsDark = () => useSyncExternalStore(listen, isDark, () => false);
