"use client";

import { useLayoutEffect, useRef } from "react";
import { SLOWING } from "@/components/binder/use-settling.ts";
import { calm } from "@/lib/calm.ts";

/** Time of a card on its way to another place, and of one that comes or leaves. */
const GLIDE_MS = 220;
const FADE_MS = 180;

type Spot = { cell: HTMLElement; x: number; y: number; width: number; height: number };

/** The cards of a list, in order. The places are the ones of the page: they do not follow what is still moving. */
export const cellsOf = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>("[data-card]")];

/** What scrolls a list: a box around it, or the whole window it is in. */
export function scrollerOf(list: HTMLElement): HTMLElement {
  let at = list.parentElement;
  while (at && !/auto|scroll/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
  return at ?? document.documentElement;
}

/**
 * No card of a list changes in one frame. The ones that stay glide to their new place, also from the middle of the way
 * to another one. A new card appears, and one that leaves fades in `air`, a layer as large as the list. The cards have
 * their id in data-card.
 */
export function useGlide({ list, air, order, visible }: {
  list: React.RefObject<HTMLElement | null>;
  air: React.RefObject<HTMLElement | null>;
  order: string[];
  /** A list in a closed tab has no places. */
  visible: boolean;
}) {
  const before = useRef<{ spots: Map<string, Spot>; wide: number; high: number }>(null);
  const gliding = useRef(new WeakMap<HTMLElement, Animation>());
  const closing = useRef<{ way: Animation; from: number }>(null);

  useLayoutEffect(() => {
    const box = list.current;
    const was = before.current;
    before.current = null;
    if (!box || !visible) return;
    // A list that gets shorter loses its scroll at the first look at its places: until then it is as high as it was, with
    // what is still open of the rows lost before.
    const open = 1 - (closing.current?.way.effect?.getComputedTiming().progress ?? 1);
    const high = (was?.high ?? 0) + open * (closing.current?.from ?? 0);
    const hold = box.animate({ paddingBottom: [`${high}px`, `${high}px`] }, 1000);
    const spots = new Map(
      cellsOf(box).map((cell) => [cell.dataset.card!, { cell, x: cell.offsetLeft, y: cell.offsetTop, width: cell.offsetWidth, height: cell.offsetHeight }]),
    );
    before.current = { spots, wide: box.offsetWidth, high: box.offsetHeight - high };
    // With another width every place is another one.
    if (!was || was.wide !== box.offsetWidth || calm()) return hold.cancel();

    const view = scrollerOf(box).getBoundingClientRect();
    const { top } = box.getBoundingClientRect();
    const seen = (y: number, { height }: Spot) => y + height > view.top - top && y < view.bottom - top;
    // Everything is read before anything moves.
    const moves = [...spots].flatMap(([id, to]) => {
      const { cell } = to;
      const from = was.spots.get(id);
      if (!from) {
        if (!seen(to.y, to)) return [];
        return () => cell.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], { duration: FADE_MS, easing: "ease-out" });
      }
      if (from.x === to.x && from.y === to.y) return [];
      const [x = 0, y = 0] = (getComputedStyle(cell).translate.match(/-?[\d.]+/g) ?? []).map(Number);
      const start = { x: from.x + x, y: from.y + y };
      return () => {
        gliding.current.get(cell)?.cancel();
        if (!seen(start.y, to) && !seen(to.y, to)) return;
        const way = [{ translate: `${start.x - to.x}px ${start.y - to.y}px` }, { translate: "0px 0px" }];
        gliding.current.set(cell, cell.animate(way, { duration: GLIDE_MS, easing: SLOWING }));
      };
    });
    was.spots.forEach((spot, id) => {
      if (spots.has(id) || !seen(spot.y, spot)) return;
      // React has taken it away, so it can go in the air.
      const { cell, x, y, width } = spot;
      cell.inert = true;
      cell.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${width}px`;
      air.current?.append(cell);
      cell.animate([{ opacity: 1 }, { opacity: 0, scale: 0.9 }], { duration: FADE_MS, easing: "ease-out", fill: "forwards" }).onfinish = () => cell.remove();
    });
    moves.forEach((move) => move());
    // A row that is lost closes after its card has faded.
    hold.cancel();
    if (was.high <= before.current.high) return;
    const from = high - before.current.high;
    const way = box.animate({ paddingBottom: [`${from}px`, "0px"] }, { duration: GLIDE_MS, delay: FADE_MS, fill: "backwards", easing: SLOWING });
    closing.current = { way, from };
  }, [air, list, order, visible]);
}
