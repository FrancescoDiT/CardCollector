import { useSyncExternalStore } from "react";

/** Whether a media query matches. The server cannot know it, so it draws the page as `onServer` says. */
export function useMedia(query: string, onServer: boolean) {
  return useSyncExternalStore(
    (tell) => {
      const media = matchMedia(query);
      media.addEventListener("change", tell);
      return () => media.removeEventListener("change", tell);
    },
    () => matchMedia(query).matches,
    () => onServer,
  );
}
