// What a person chooses in a page and is kept in its address, `?tab=alerts&page=2`, so that a reload and Back find it.
import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { PageNumber } from "@/contracts/values.ts";

type Words = Readonly<Record<string, string | null>>;

/** The address of now with some other words. Null takes one away. */
function addressWith(some: Words): string {
  const words = new URLSearchParams(location.search);
  for (const [name, value] of Object.entries(some)) {
    if (value === null) words.delete(name);
    else words.set(name, value);
  }
  return words.size > 0 ? `${location.pathname}?${words}` : location.pathname;
}

/** For what the browser can show by itself. The server is not asked, and `useSearchParams` has the new words. */
export const changeAddress = (some: Words) => history.replaceState(null, "", addressWith(some));

/**
 * For a choice that the server needs: `const [order, choose] = useAskedChoice("sort", order, "added")`, with the one of the address and the usual one,
 * which is not written there. The press shows it at once, and each block follows when it is ready. The list starts again from its first page.
 */
export function useAskedChoice<Value extends string | null>(name: string, asked: Value, usual: Value) {
  const router = useRouter();
  const [value, show] = useOptimistic(asked);
  const choose = (next: Value) =>
    startTransition(() => {
      show(next);
      router.replace(addressWith({ [name]: next === usual ? null : next, page: null }), { scroll: false });
    });
  return [value, choose] as const;
}

/** How many pages of the list are open. `most` is how many it has. */
export function useOpenPages(most: number) {
  const open = Math.min(most, PageNumber.catch(1).parse(Number(useSearchParams().get("page")) || 1));
  return [open, () => changeAddress({ page: String(open + 1) })] as const;
}
