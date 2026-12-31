import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { readAddress, writeAddress, type CardListAddress, type Filters } from "@/contracts/cards.ts";
import { useAddress } from "@/lib/back.ts";
import { leaveList } from "@/lib/last-list.ts";

type Choices = Omit<CardListAddress, "game">;
type State = {
  /** What the person has chosen. The words of the search are the ones in the field, with the space that was just typed. */
  list: CardListAddress;
  /** The words that are asked: those of the field after a pause. */
  query: string;
  /** The address of the browser, as this state has seen it. */
  seen: string;
  /** The addresses of the choices made since. The browser gets one of them later, and that is not a new list. */
  ahead: string[];
};

const wordsOf = (list: CardListAddress) => writeAddress({ ...list, filters: { ...list.filters, query: list.filters.query.trim() } }).toString();
const notSeen = (words: string, seen: string) => (words === seen ? [] : [words]);

function opened(seen: string): State {
  const list = readAddress(new URLSearchParams(seen));
  return { list, query: list.filters.query, seen, ahead: notSeen(wordsOf(list), seen) };
}

/** The same state with other choices. The press that makes one has just written the choice before it, which can still be on its way when this one is undone. */
function chosen(state: State, list: CardListAddress): State {
  const words = wordsOf(list);
  const settled = words === state.seen && location.search.slice(1) === state.seen;
  return { ...state, list, ahead: settled ? [] : [...state.ahead, words] };
}

/** The filters that the server had to leave out, because what they name is gone. Only the ones that were asked: the person can have chosen others since. */
const NAMED = ["sets", "collections", "places", "rarities"] as const;
function without(filters: Filters, asked: Filters, used: Filters): Filters {
  const kept = NAMED.map((name) => {
    const gone = new Set<string>(asked[name].filter((value) => !(used[name] as readonly string[]).includes(value)));
    return [name, gone.size > 0 ? filters[name].filter((value) => !gone.has(value)) : filters[name]] as const;
  });
  return kept.some(([name, values]) => values.length < filters[name].length) ? { ...filters, ...Object.fromEntries(kept) } : filters;
}

/**
 * The choices of the list. They start from the address, and the address follows them. When it becomes one that these choices did not write, the list starts
 * again from it: another game, Back, a saved filter opened from the search of the app.
 */
export function useCardList() {
  const seen = useSearchParams().toString();
  const [state, setState] = useState(() => opened(seen));
  if (state.seen !== seen) {
    const own = state.ahead.indexOf(seen);
    setState(own < 0 ? opened(seen) : { ...state, seen, ahead: state.ahead.slice(own + 1) });
  }
  const { list, query } = state;
  const words = wordsOf(list);
  useAddress(words);

  const typed = list.filters.query.trim();
  useEffect(() => {
    const timer = setTimeout(() => setState((now) => (now.query === typed ? now : { ...now, query: typed })), 250);
    return () => clearTimeout(timer);
  }, [typed]);

  const last = useRef(words);
  useEffect(() => { last.current = words; }, [words]);
  useEffect(() => leaveList(seen), [seen]);
  useEffect(() => () => leaveList(last.current), []); // what the last press has written is not in `seen` yet

  /** Another filter, order or view starts again from the first page. */
  const change = useCallback((some: Partial<Choices>) => setState((now) => chosen(now, { ...now.list, page: 1, ...some })), []);
  /** From the filters of now, so that two quick presses are both counted. */
  const filter = useCallback(
    (some: (now: Filters) => Partial<Filters>) => setState((now) => chosen(now, { ...now.list, page: 1, filters: { ...now.list.filters, ...some(now.list.filters) } })),
    [],
  );
  const forget = useCallback(
    (asked: Filters, used: Filters) =>
      setState((now) => {
        const filters = without(now.list.filters, asked, used);
        return filters === now.list.filters ? now : chosen(now, { ...now.list, filters });
      }),
    [],
  );
  return { list, words, question: { filters: { ...list.filters, query }, game: list.game, sort: list.sort, direction: list.direction }, change, filter, forget };
}
export type CardList = ReturnType<typeof useCardList>;
