import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { loadAgain } from "./reread.ts";

/** For every `not-found.tsx`. Next.js leaves such a page only with another path, not with another filter of the same one. */
export function useLostPage() {
  const words = useSearchParams().toString();
  const [wrong] = useState(words);
  useEffect(() => { if (words !== wrong) void loadAgain(); }, [words, wrong]);
}
