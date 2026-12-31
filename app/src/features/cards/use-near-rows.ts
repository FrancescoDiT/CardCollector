import { useEffect, useState, type RefObject } from "react";

/**
 * Like `useNear`, for one page of cards that are cells of a grid, or rows of a table, together with the other pages. There is no box around them, so it
 * looks at each one. `rows` is another one when they are others.
 */
export function useNearRows(page: RefObject<Element | null>, rows: unknown) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const here = new Set<Element>();
    const watch = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) if (isIntersecting) here.add(target); else here.delete(target);
      setNear(here.size > 0);
    }, { rootMargin: "100% 0px" });
    for (const row of page.current!.children) watch.observe(row);
    return () => watch.disconnect();
  }, [page, rows]);
  return near;
}
