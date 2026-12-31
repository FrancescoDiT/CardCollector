import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAddress } from "@/lib/back.ts";
import { filtersIn } from "./choices.ts";

const PAUSE = 250;
const searchIn = (words: URLSearchParams) => filtersIn(Object.fromEntries(words)).search;

/** The words of the search: `typed` in the field, and `search`, the ones to ask, after a pause. The address gets them later, as `useAddress` does, and Back brings them back. */
export function useTypedSearch() {
  const address = useSearchParams();
  const path = usePathname();
  const [typed, type] = useState(() => searchIn(address));
  const [search, setSearch] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), PAUSE);
    return () => clearTimeout(timer);
  }, [typed]);
  useEffect(() => {
    const back = () => { if (location.pathname === path) type(searchIn(new URLSearchParams(location.search))); };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [path]);
  const words = new URLSearchParams(address);
  if (typed.trim() !== (words.get("search") ?? "")) {
    words.delete("page"); // the pages that were open are of the other list
    words.delete("soon");
    if (typed.trim()) words.set("search", typed.trim());
    else words.delete("search");
  }
  useAddress(words.toString());
  return { typed, type, search };
}
