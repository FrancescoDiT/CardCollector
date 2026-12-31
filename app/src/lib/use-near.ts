import { useEffect, useState, type RefObject } from "react";

/** Whether an element is less than a screen away from the window. One page of a long list asks for its rows only then. The server does not know it, and says no. */
export function useNear(place: RefObject<Element | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => setNear(entries.at(-1)!.isIntersecting), { rootMargin: "100% 0px" });
    watch.observe(place.current!);
    return () => watch.disconnect();
  }, [place]);
  return near;
}
