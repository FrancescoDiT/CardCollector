import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAddress } from "@/lib/back.ts";
import { viewIn, wordsOf, type View } from "./view.ts";

const PAUSE = 250;
type State = {
  /** The search is the text of the field, with the space that was just typed. */
  view: View;
  /** The words that are asked: those of the field after a pause. */
  search: string;
  /** The address of the browser, as this state has seen it. */
  seen: string;
  /** The addresses of the choices made since. The browser gets one of them later, and that is not another view. */
  ahead: string[];
};

function opened(seen: string): State {
  const view = viewIn(Object.fromEntries(new URLSearchParams(seen)));
  const words = wordsOf(view);
  return { view, search: view.search, seen, ahead: words === seen ? [] : [words] };
}

/** The press that makes a choice has just written the address of the one before it, which can still be on its way when this one goes back. */
function chosen(state: State, view: View): State {
  const words = wordsOf(view);
  const settled = words === state.seen && location.search.slice(1) === state.seen;
  return { ...state, view, ahead: settled ? [] : [...state.ahead, words] };
}

/** What is seen of a collection. It starts from the address, and the address follows it. When it becomes one that these choices did not write (another game, Back) the view starts again from it. */
export function useView() {
  const seen = useSearchParams().toString();
  const [state, setState] = useState(() => opened(seen));
  if (state.seen !== seen) {
    const own = state.ahead.indexOf(seen);
    setState(own < 0 ? opened(seen) : { ...state, seen, ahead: state.ahead.slice(own + 1) });
  }
  const { view } = state;
  useAddress(wordsOf(view));

  const typed = view.search.trim();
  useEffect(() => {
    const timer = setTimeout(() => setState((now) => (now.search === typed ? now : { ...now, search: typed })), PAUSE);
    return () => clearTimeout(timer);
  }, [typed]);

  /** Another choice starts again from the first page. A function has the view of now, for what is decided later, like an undo. */
  const change = useCallback((some: Partial<View> | ((now: View) => Partial<View> | null)) => setState((now) => {
    const next = typeof some === "function" ? some(now.view) : some;
    return next === null ? now : chosen(now, { ...now.view, page: 1, ...next });
  }), []);
  return { view, asked: { ...view, search: state.search }, change };
}
