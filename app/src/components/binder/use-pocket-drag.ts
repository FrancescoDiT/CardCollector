"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Press, type RefObject } from "react";
import type { PageTurner } from "./turning-pages.tsx";
import type { Hand } from "./use-settling.ts";

/** Pixels the pointer moves before a press becomes a drag. A finger is never quite still. */
export const SLACK = 5;
export const SLACK_TOUCH = 10;
/** A finger holds still this long to take a card. A quicker one scrolls the page or opens the card. */
export const HOLD_MS = 350;
const BEAT_MS = 40;
/** A card put down between two pockets goes in the nearest one. */
const GAP = 8;
/** A card taken near the edge turns no page until it has moved this far. */
const AWAY = 24;

export type Drag = {
  from: number;
  /** Pocket under the pointer. */
  over: number | null;
  /** Size of the card that follows the pointer, and where it starts. */
  width: number;
  x: number;
  y: number;
};

/**
 * Moves a card between elements marked with data-pocket. Over the edge of the binder the card is over no pocket, and the page turns. Pointer events, so mouse,
 * pen and touch share the same code.
 */
export function usePocketDrag({
  turner,
  onDrop,
}: {
  turner: RefObject<PageTurner | null>;
  /** `to` is null when the card goes back where it was. The binder may show another page by then. */
  onDrop: (from: number, to: number | null) => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  /** For the last bit of its way, after React has taken the ghost away. */
  const handRef = useRef<Hand>(null);
  const stop = useRef<(() => void) | null>(null);
  const dragging = useRef(false);
  /** A click arrives after a drag that ends where it started: it is not a press. */
  const dragged = useRef(false);
  // The pages can be read while a card is in hand, so the drop is for the pockets of the moment when it is put down.
  const latest = useRef(onDrop);
  useLayoutEffect(() => { latest.current = onDrop; });

  useEffect(() => {
    const node = area.current;
    // While a card is held the page must not scroll. React listeners are passive, so this one is added by hand.
    const still = (event: TouchEvent) => {
      if (dragging.current) event.preventDefault();
    };
    node?.addEventListener("touchmove", still, { passive: false });
    return () => {
      node?.removeEventListener("touchmove", still);
      stop.current?.();
    };
  }, []);

  /** `pocket` is the element pressed, `from` its number. */
  const start = (event: Press, pocket: HTMLElement, from: number) => {
    dragged.current = false;
    // Control and a click open the menu on a Mac, and the end of that press never arrives.
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return;
    stop.current?.();
    const { pointerId, clientX, clientY } = event;
    const touch = event.pointerType === "touch";
    const width = pocket.offsetWidth;
    const at = { x: clientX, y: clientY };
    let over: number | null = null;
    let away = false;
    let beat: ReturnType<typeof setInterval> | undefined;

    /**
     * The pocket of the open pages at this point. Its place decides, and not what is drawn there: a page that is still turning, or a message, covers pockets
     * that can take the card already.
     */
    const pocketHere = (slack: number) => {
      // Here the pockets have scrolled away.
      if (document.elementFromPoint(at.x, at.y)?.closest("header, nav")) return null;
      let nearest: number | null = null;
      let best = slack;
      area.current?.querySelectorAll<HTMLElement>("[data-page]:not([inert]) [data-pocket]").forEach((pocket) => {
        const { left, right, top, bottom } = pocket.getBoundingClientRect();
        const distance = Math.hypot(Math.max(left - at.x, 0, at.x - right), Math.max(top - at.y, 0, at.y - bottom));
        if (distance > best) return;
        best = distance;
        nearest = Number(pocket.dataset.pocket);
      });
      return nearest;
    };

    const sense = () => {
      if (Math.hypot(at.x - clientX, at.y - clientY) > AWAY) away = true;
      const edge = away ? (turner.current?.carry(at.x, at.y) ?? 0) : 0;
      over = edge === 0 ? pocketHere(GAP) : null;
      setDrag((now) => (now && now.over !== over ? { ...now, over } : now));
    };

    const begin = () => {
      dragging.current = true;
      dragged.current = true;
      // A long press would also open the menu of the link.
      window.addEventListener("contextmenu", noMenu);
      setDrag({ from, over: from, width, ...at });
      beat = setInterval(() => {
        // The page can turn or scroll under a pointer that does not move.
        sense();
        // Under the top bar or over the bottom one the page scrolls by itself.
        if (at.y < 90) window.scrollBy(0, -10);
        if (at.y > window.innerHeight - 70) window.scrollBy(0, 10);
      }, BEAT_MS);
    };

    const hold = touch ? setTimeout(begin, HOLD_MS) : undefined;

    const finish = (drop: boolean) => {
      const done = dragging.current;
      if (done && drop) {
        sense();
        // Over the edge the card waits for the page. Put down there, it goes in the pocket it covers.
        over ??= pocketHere(0);
      }
      clearTimeout(hold);
      clearInterval(beat);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("contextmenu", noMenu);
      stop.current = null;
      dragging.current = false;
      const picture = ghost.current?.firstElementChild as HTMLElement | null | undefined;
      if (done && picture) handRef.current = { picture, spot: { left: at.x - width / 2, top: at.y - picture.offsetHeight / 2, width }, from };
      setDrag(null);
      if (done) turner.current?.letGo();
      // The hand of a click is not always still.
      if (!touch && drop && over === from && !away) dragged.current = false;
      if (done && over !== from) latest.current(from, drop ? over : null);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      // The button came up where the page could not hear it.
      if (!touch && e.buttons === 0) return finish(false);
      at.x = e.clientX;
      at.y = e.clientY;
      if (dragging.current) {
        if (ghost.current) ghost.current.style.translate = `${at.x}px ${at.y}px`;
        sense();
      } else if (Math.hypot(at.x - clientX, at.y - clientY) > (touch ? SLACK_TOUCH : SLACK)) {
        if (touch) finish(false);
        else begin();
      }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      // The last movements may not have arrived.
      at.x = e.clientX;
      at.y = e.clientY;
      finish(true);
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) finish(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !dragging.current) return;
      e.stopPropagation();
      finish(false);
    };
    const noMenu = (e: Event) => e.preventDefault();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    stop.current = () => finish(false);
  };

  return { drag, area, ghost, handRef, start, wasDragged: () => dragged.current };
}
