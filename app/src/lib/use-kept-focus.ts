import { useEffect, useRef } from "react";

/** From here the keyboard comes back to the button that has opened it. */
const POPUP = "[role=dialog], [role=alertdialog], [role=menu]";

/**
 * A button can go away with its own press, or with the row that a change has taken away, also while its window is open, and the keyboard would start again
 * from the top of the page. The nearest thing around it with `tabIndex={-1}` gets it, up to the element of this ref, which has one too:
 * `const area = useKeptFocus<HTMLDivElement>()`.
 */
export function useKeptFocus<Element extends HTMLElement>() {
  const area = useRef<Element>(null);
  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    let last: { element: HTMLElement; around: HTMLElement[] } | null = null;
    const comes = ({ target }: Event) => {
      const element = target as HTMLElement;
      const inside: HTMLElement[] = [];
      for (let one = element.parentElement; one && area.current?.contains(one); one = one.parentElement) if (one.getAttribute("tabindex") === "-1") inside.push(one);
      if (area.current?.contains(element)) last = { element, around: inside };
      else if (last?.element.isConnected && !element.closest(POPUP)) last = null;
    };
    // A press on nothing. Some browsers say the same of what they are taking away, and that one is not forgotten.
    const leaves = ({ relatedTarget }: FocusEvent) => { if (!relatedTarget) queueMicrotask(() => { if (last?.element.isConnected && document.activeElement === document.body) last = null; }); };
    document.addEventListener("focusin", comes, { signal });
    document.addEventListener("focusout", leaves, { signal });
    const changes = new MutationObserver(() => {
      if (!last || last.element.isConnected || document.activeElement?.closest(POPUP)) return;
      const { around } = last;
      last = null;
      setTimeout(() => around.find((one) => one.isConnected)?.focus({ preventScroll: true })); // after the window that closes, which would choose an older button
    });
    changes.observe(area.current!, { childList: true, subtree: true });
    changes.observe(document.body, { childList: true }); // the windows are there
    return () => { stop.abort(); changes.disconnect(); };
  }, []);
  return area;
}
