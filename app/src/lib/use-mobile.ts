import { useMedia } from "./use-media.ts";

/** Narrower than a tablet. The server draws the wide page. */
export const useIsMobile = () => useMedia("(max-width: 767px)", false);
