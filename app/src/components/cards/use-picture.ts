"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { leave, onArrival, passBy, versionOf, want, type Asker } from "@/lib/picture-line.ts";

/** One for the whole page. It tells who comes within half a screen of what is seen, and who goes away. */
let observer: IntersectionObserver | undefined;
const watched = new WeakMap<Element, (near: boolean) => void>();
function watch(element: Element, tell: (near: boolean) => void) {
  observer ??= new IntersectionObserver((entries) => { for (const { target, isIntersecting } of entries) watched.get(target)?.(isIntersecting); }, { rootMargin: "50%" });
  watched.set(element, tell);
  observer.observe(element);
  return () => observer!.unobserve(element);
}

type Picture<Element> = {
  /** For the element that keeps the place of the picture, whatever is in it. */
  place: RefObject<Element | null>;
  /** "missing" when there is none, or its source does not answer. The next time that the screen is opened it is asked again. */
  state: "waiting" | "here" | "missing";
  /** It arrived while somebody was looking at its shape, so it appears slowly. One that was already seen is there at once. */
  waited: boolean;
  /** Another one for a new picture at the same address: it is the `key` of the `img`. */
  version: number;
};

/** A picture of ours that stands in the line (src/lib/picture-line.ts). Write its address in the page only when it is "here": then the browser has it already. */
export function usePicture<Element extends HTMLElement>(address: string | null): Picture<Element> {
  const place = useRef<Element>(null);
  const version = useSyncExternalStore(onArrival, () => (address === null ? 0 : versionOf(address)), () => 0);
  const [failed, setFailed] = useState<string | null>(null);
  const [first, setFirst] = useState({ address, version });
  if (first.address !== address) setFirst({ address, version }); // another picture in the same place
  const state = version > 0 ? "here" : address === null || failed === address ? "missing" : "waiting";
  useEffect(() => {
    if (state !== "waiting" || address === null || !place.current) return;
    const asker: Asker = { near: false, fail: () => setFailed(address) };
    const forget = watch(place.current, (near) => (near ? want : passBy)(address, asker));
    return () => {
      forget();
      leave(address, asker);
    };
  }, [address, state]);
  return { place, state, waited: first.version === 0, version };
}
