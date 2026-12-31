import { useEffect } from "react";

const CONTROL = "a, button, input, select, textarea, [role=option], [role^=menuitem], [role=switch], [role=checkbox], [role=radio]";

/** What an event of the mouse is on. The pages of a binder pass under the pointer on purpose, so a binder counts as one control. */
function controlOf({ target }: MouseEvent): Element | null {
  const at = target as Element;
  return at.closest("[data-binder]") ?? at.closest("label")?.control ?? at.closest(CONTROL);
}

/**
 * The second click of a double click counts only on the control of the first one. The first click can close a window, take its own row away or open
 * another page: the second would press what has come under the pointer. Once, around every page.
 */
export function useSteadyClicks() {
  useEffect(() => {
    const stop = new AbortController();
    const early = { signal: stop.signal, capture: true };
    let first: Element | null = null;
    addEventListener("mousedown", (event) => { if (event.detail === 1) first = controlOf(event); }, early);
    addEventListener("click", (event) => {
      if (event.detail < 2 || !event.isTrusted) return;
      const control = controlOf(event);
      if (control === first && !control?.matches("[type=submit]")) return; // a form is sent once, however fast its button is pressed
      event.preventDefault();
      event.stopPropagation();
    }, early);
    return () => stop.abort();
  }, []);
}
