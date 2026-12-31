import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { periodIn, writePeriod, type Chosen } from "./choices.ts";

/** The period of the address. A new one is marked at the press, and each block of the page follows when it is ready. */
export function usePeriod() {
  const router = useRouter();
  const path = usePathname();
  const [chosen, show] = useOptimistic(periodIn(Object.fromEntries(useSearchParams())));
  const choose = (next: NonNullable<Chosen>) =>
    startTransition(() => {
      show(next);
      const words = new URLSearchParams(location.search);
      writePeriod(words, next);
      router.replace(`${path}?${words}`, { scroll: false });
    });
  return { chosen, choose };
}
