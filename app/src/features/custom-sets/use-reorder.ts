"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { copyOf } from "@/components/binder/leaf-picture.ts";
import { HOLD_MS, SLACK, SLACK_TOUCH } from "@/components/binder/use-pocket-drag.ts";
import { calm } from "@/lib/calm.ts";
import { moved } from "./card-list.ts";
import { cellsOf, scrollerOf } from "./use-glide.ts";

/** Time of a card that was let go, on its way to its place. */
const LAND_MS = 260;
/** Near an edge of the list, in pixels, it scrolls by itself. This far out of it the card goes back. */
const EDGE = 48;
const OUT = 40;

/** A card in hand, and the place it has now. */
type Held = { id: string; at: number; keys: boolean };

/** The picture of a card that follows the pointer, above every window. */
function liftOff(cell: HTMLElement) {
  const box = cell.getBoundingClientRect();
  const ghost = document.createElement("div");
  ghost.ariaHidden = "true";
  ghost.style.cssText = `position:fixed;left:0;top:0;width:${box.width}px;z-index:70;pointer-events:none;translate:${box.left}px ${box.top}px`;
  const picture = copyOf(cell.querySelector("[data-picture]")!);
  picture.style.cssText = "border-radius:4.6% / 3.3%;box-shadow:0 0 0 0 rgb(0 0 0 / 0)";
  if (!calm()) picture.style.transition = "rotate 160ms ease-out,scale 160ms ease-out,box-shadow 160ms ease-out";
  ghost.append(picture);
  document.body.append(ghost);
  // The first look must be there, or the change would have no start.
  picture.getBoundingClientRect();
  picture.style.rotate = "3deg";
  picture.style.scale = "1.05";
  picture.style.boxShadow = "0 18px 36px -8px rgb(0 0 0 / 0.45)";
  return { ghost, picture, left: box.left, top: box.top, width: box.width, height: box.height };
}

const slowing = (t: number) => 1 - (1 - t) ** 3;

/**
 * Brings the picture down on its card. The card can still be moving, or scroll away, so its place is read at every
 * frame. Then the picture goes away and the card has its full colour, in the same frame.
 */
function land(ghost: HTMLElement, picture: HTMLElement, from: { x: number; y: number }, cell: HTMLElement | undefined) {
  if (!cell || calm()) return ghost.remove();
  cell.dataset.landing = "";
  picture.style.transitionDuration = `${LAND_MS}ms`;
  picture.style.rotate = "0deg";
  picture.style.scale = "1";
  picture.style.boxShadow = "0 0 0 0 rgb(0 0 0 / 0)";
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.max(0, now - start) / LAND_MS;
    const to = cell.getBoundingClientRect();
    if (t >= 1 || !cell.isConnected || to.width === 0) {
      ghost.remove();
      delete cell.dataset.landing;
      return;
    }
    const part = slowing(t);
    ghost.style.translate = `${from.x + (to.left - from.x) * part}px ${from.y + (to.top - from.y) * part}px`;
    requestAnimationFrame(step);
  };
  step(start);
}

/**
 * Changes the order of a list of cards by mouse, pen, finger or keyboard. While a card is in hand the others already
 * make room for it, so `order` is what the list will be. The cells have their id in data-card, and inside them the
 * part to carry is marked with data-picture.
 */
export function useReorder({ ids, list, onMove, onBack }: {
  ids: string[];
  list: React.RefObject<HTMLElement | null>;
  onMove: (id: string, from: number, to: number) => void;
  /** The card is where it was before. */
  onBack?: (id: string, at: number) => void;
}) {
  const [held, setHeld] = useState<Held | null>(null);
  const abort = useRef<(() => void) | null>(null);
  const from = held ? ids.indexOf(held.id) : -1;
  const order = useMemo(() => (held && from >= 0 ? moved(ids, from, held.at) : ids), [from, held, ids]);

  useEffect(() => () => abort.current?.(), []);

  /** Ends with the card in its new place, or with the one it had. */
  const putDown = (keep: boolean) => {
    if (!held) return;
    setHeld(null);
    if (keep && from >= 0 && held.at !== from) onMove(held.id, from, held.at);
    else onBack?.(held.id, from);
  };

  // Esc leaves the card where it was. The window would hear the key too, and close.
  const byKeys = held?.keys ?? false;
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    // First back to its place, as with a key that moves it, so the list follows it.
    flushSync(() => setHeld((now) => now && { ...now, at: from }));
    putDown(false);
  });
  useEffect(() => {
    if (!byKeys) return;
    const listen = (event: KeyboardEvent) => escape(event);
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  }, [byKeys]);

  // A drag begins after the press, when a card held with the keyboard has already been put down.
  const latest = useRef(ids);
  useEffect(() => {
    latest.current = ids;
  }, [ids]);

  // While a card is in hand the finger must not scroll. React listeners are passive, so this one is added by hand.
  const dragging = useRef(false);
  useEffect(() => {
    const box = list.current;
    const still = (event: TouchEvent) => {
      if (dragging.current) event.preventDefault();
    };
    box?.addEventListener("touchmove", still, { passive: false });
    return () => box?.removeEventListener("touchmove", still);
  }, [list]);

  const start = (event: React.PointerEvent, cell: HTMLElement) => {
    // Control and a click open the menu on a Mac, and the end of that press never arrives.
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return;
    abort.current?.();
    putDown(true);
    const box = list.current!;
    const id = cell.dataset.card!;
    const { pointerId, clientX, clientY } = event;
    const touch = event.pointerType === "touch";
    const at = { x: clientX, y: clientY };
    const scroller = scrollerOf(box);
    let lifted: ReturnType<typeof liftOff> | null = null;
    let [home, slot] = [-1, -1];
    let frame = 0;
    let drawn = 0;

    const spot = () => ({ x: lifted!.left + at.x - clientX, y: lifted!.top + at.y - clientY });

    /** The place nearest to the middle of the card in hand. */
    const sense = () => {
      const view = scroller.getBoundingClientRect();
      const outside = at.x < view.left - OUT || at.x > view.right + OUT || at.y < view.top - OUT || at.y > view.bottom + OUT;
      let next = home;
      if (!outside) {
        const { left, top } = box.getBoundingClientRect();
        const { x, y } = spot();
        const middle = { x: x - left + lifted!.width / 2, y: y - top + lifted!.height / 2 };
        let best = Infinity;
        cellsOf(box).forEach((other, i) => {
          const distance = Math.hypot(other.offsetLeft + other.offsetWidth / 2 - middle.x, other.offsetTop + other.offsetHeight / 2 - middle.y);
          if (distance >= best) return;
          best = distance;
          next = i;
        });
      }
      if (next === slot) return;
      slot = next;
      setHeld({ id, at: next, keys: false });
    };

    const follow = (now: number) => {
      const { top, bottom } = scroller.getBoundingClientRect();
      const pull = Math.min(0, at.y - top - EDGE) + Math.max(0, at.y - bottom + EDGE);
      // As fast on a screen that draws ten times in a second as on one that draws 120 times
      const frames = Math.min(250, now - (drawn || now)) / (1000 / 60);
      drawn = now;
      if (pull !== 0) scroller.scrollTop += Math.max(-14, Math.min(14, pull / 4)) * frames;
      // The list can move under a pointer that is still.
      sense();
      frame = requestAnimationFrame(follow);
    };

    const begin = () => {
      dragging.current = true;
      home = slot = latest.current.indexOf(id);
      // A key can take the card out while it is pressed.
      if (home < 0) return release();
      lifted = liftOff(cell);
      // A long press would also open the menu of the picture.
      window.addEventListener("contextmenu", noMenu);
      setHeld({ id, at: home, keys: false });
      frame = requestAnimationFrame(follow);
    };
    const hold = touch ? setTimeout(begin, HOLD_MS) : undefined;

    const release = () => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("contextmenu", noMenu);
      dragging.current = false;
      abort.current = null;
    };
    const finish = (drop: boolean) => {
      if (lifted && drop) sense();
      release();
      if (!lifted) return;
      const to = drop ? slot : home;
      const start = spot();
      // The order must be on the page before the card flies to its place.
      flushSync(() => {
        setHeld(null);
        if (to === home) onBack?.(id, home);
        else onMove(id, home, to);
      });
      const placed = cellsOf(box).find((other) => other.dataset.card === id);
      land(lifted.ghost, lifted.picture, start, placed);
      placed?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      // The button came up where the page could not hear it.
      if (!touch && e.buttons === 0) return finish(false);
      at.x = e.clientX;
      at.y = e.clientY;
      if (lifted) {
        const { x, y } = spot();
        lifted.ghost.style.translate = `${x}px ${y}px`;
      } else if (Math.hypot(at.x - clientX, at.y - clientY) > (touch ? SLACK_TOUCH : SLACK)) {
        if (touch) release();
        else begin();
      }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      at.x = e.clientX;
      at.y = e.clientY;
      finish(true);
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) finish(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !lifted) return;
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    };
    const noMenu = (e: Event) => e.preventDefault();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    abort.current = () => {
      release();
      lifted?.ghost.remove();
    };
  };

  /** Takes a card with the keyboard, or puts it down. */
  const toggle = (id: string) => {
    // A key does not put down what the pointer holds.
    if (held && !held.keys) return;
    if (held) putDown(true);
    else setHeld({ id, at: ids.indexOf(id), keys: true });
  };
  const moveTo = (at: number) => setHeld((now) => now && { ...now, at });

  return { held, order, start, toggle, moveTo, putDown };
}
