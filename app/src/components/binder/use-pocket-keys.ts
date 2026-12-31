import { useEffect, useEffectEvent, useState, type KeyboardEvent as Key, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { Side } from "./curl.ts";
import { neighbour, pocketAt, POCKETS, type Pockets } from "./pockets.ts";

/** Where the arrows already do something else. */
const OWN_ARROWS =
  "input, textarea, select, [contenteditable], [role=dialog], [role=alertdialog], [role=menu], [role=listbox], [role=combobox], [role=radiogroup], [role=tablist], [role=slider], [role=grid], .react-flow";

/** A card taken with the keyboard, and the pocket it would go to. */
type Held = { from: number; to: number };

/**
 * The arrows turn the pages, also when nothing has the focus. Space takes the card of a pocket: then the arrows and Page up and Page down choose another
 * pocket, Enter or Space puts it down and Escape leaves it where it was.
 */
export function usePocketKeys({ area, pockets, pages, step, cardAt, pageOf, first, turn, open, onMove }: {
  area: RefObject<HTMLElement | null>;
  pockets: Pockets;
  pages: number;
  /** Pages on the screen. */
  step: number;
  first: number;
  /** The first page on the screen when the one of this pocket is open. */
  pageOf: (index: number) => number;
  /** The pocket of an event, when its card can be moved. */
  cardAt: (event: Key) => { index: number } | null;
  turn: (side: Side, again?: boolean) => void;
  open: (index: number) => void;
  onMove?: (from: number, to: number) => void;
}) {
  const [held, setHeld] = useState<Held | null>(null);

  const target = held?.to;
  useEffect(() => {
    if (target !== undefined) area.current?.querySelector(`[data-page] [data-pocket="${target}"]`)?.scrollIntoView({ block: "nearest" });
  }, [area, target]);

  const onArrow = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target instanceof Element && event.target.closest(OWN_ARROWS)) return;
    turn(event.key === "ArrowLeft" ? -1 : 1, event.repeat);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onArrow(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  const putDown = ({ from, to }: Held) => {
    if (pocketAt(pockets, to) === undefined) return; // nobody knows yet what is there
    // The card is in its pocket, on the screen, before that pocket takes the focus.
    flushSync(() => {
      setHeld(null);
      if (to === from) open(from);
      else onMove?.(from, to);
    });
    area.current?.querySelector<HTMLElement>(`[data-page]:not([inert]) [data-pocket="${to}"] a`)?.focus();
  };
  const whileHeld = (event: Key, now: Held) => {
    const goal = neighbour(now.to, event.key, step);
    if (event.key === "Escape") putDown({ from: now.from, to: now.from });
    else if (event.key === "Enter" || event.key === " ") {
      if (!event.repeat) putDown(now);
    } else if (goal === null) return;
    else if (goal >= 0 && goal < pages * POCKETS) {
      setHeld({ ...now, to: goal });
      if (pageOf(goal) !== first) turn(pageOf(goal) > first ? 1 : -1);
    }
    event.preventDefault();
  };

  const onKeyDown = (event: Key<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (held) return whileHeld(event, held);
    // The key that has put a card down can still be pressed. It does not open the card.
    if (event.key === "Enter" && event.repeat) event.preventDefault();
    const card = event.key === " " ? cardAt(event) : null;
    const leaves = event.key === "ArrowLeft" ? first > 0 : event.key === "ArrowRight" && first + step < pages;
    // The card can go far from its page, and a page that turns takes the focus away. So the whole binder has it.
    if ((card && !event.repeat) || (leaves && (event.target as Element).closest("[data-pocket]"))) event.currentTarget.focus({ preventScroll: true });
    if (!card) return;
    event.preventDefault();
    if (!event.repeat) setHeld({ from: card.index, to: card.index });
  };

  return { held, onKeyDown, letGo: () => setHeld(null) };
}
