import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { pocketAt as at, POCKETS, trimmed } from "@/components/binder/pockets.ts";
import { readAfter, type Block } from "@/lib/block.tsx";
import { useSteadyState } from "@/lib/steady-state.ts";

/** A card that this window has moved: from one place of the binder to another, counted from 0. `other` is the version that was there, or null. `held` and `there` are their pockets, for an answer that has only one of the two places. */
export type Move<Pocket> = { n: number; card: string; other: string | null; held: Pocket; there: Pocket | null; from: number; to: number };

/** The pockets of the last answer with the moves of this window on top. A move that the answer already has does nothing, because its two pockets hold other cards. */
export function laid<Pocket>(pockets: readonly (Pocket | null | undefined)[], moves: readonly Move<Pocket>[], versionOf: (pocket: Pocket | null | undefined) => string | null): (Pocket | null | undefined)[] {
  const now = [...pockets];
  for (const { card, other, held, there, from, to } of moves) {
    const [old, next] = [at(now, from), at(now, to)];
    if (old === undefined ? now.some((pocket) => versionOf(pocket) === card) : versionOf(old) !== card) continue;
    if (next !== undefined && versionOf(next) !== other) continue;
    while (now.length <= Math.max(from, to)) now.push(null);
    [now[from], now[to]] = [next === undefined ? there : next, old ?? held];
  }
  return trimmed(now);
}

/**
 * The binder on the screen while its cards move. There is no copy of the pockets in a state, and no `key` around the binder: a card in hand, a page in the
 * air and a card that fades go on when an answer arrives.
 * `move(from, to, send)` shows the move at once and takes it off when it is refused. After the answer of the last move that waits the binder is asked again
 * (`again`), because `arranged` and `pages` can change too. Only an answer that was asked after that moment takes the place of the moves. On a page that
 * nobody has read yet no card is put down: the answer is null and nothing is sent.
 * An answer has eight pages, and a card can go further. `hold(index)`, as soon as a card is in hand, keeps the page it was taken from, for as long as the
 * answer on the screen does not have it. After `hold(null)`, when the hand is empty, it stays until the next answer, because the card can go back to its page.
 */
export function useMoves<Pocket>(read: readonly (Pocket | null | undefined)[], block: Block & { again: () => void }, versionOf: (pocket: Pocket | null | undefined) => string | null) {
  const [{ moves, seen }, setState] = useSteadyState<{ moves: Move<Pocket>[]; seen: unknown }>({ moves: [], seen: null });
  const [kept, setKept] = useState<{ first: number; page: (Pocket | null | undefined)[]; letGo?: { seen: unknown } } | null>(null);
  const count = useRef(0);
  const waiting = useRef(0);
  if (moves.length > 0 && seen !== null && readAfter(block, seen)) setState({ moves: [], seen: null });
  if (kept?.letGo && readAfter(block, kept.letGo.seen)) setKept(null);
  // Another list starts the movements of the binder again.
  const pockets = useMemo(() => {
    const all = [...read];
    kept?.page.forEach((pocket, i) => { if (kept.first + i < all.length && all[kept.first + i] === undefined) all[kept.first + i] = pocket; });
    return laid(all, moves, versionOf);
  }, [read, kept, moves, versionOf]);
  // A card in hand calls the functions of the moment it was taken, and by then the pages can be others.
  const now = useRef({ pockets, block });
  useLayoutEffect(() => { now.current = { pockets, block }; });
  const hold = (index: number | null) => {
    if (index === null) return setKept((was) => was && { ...was, letGo: { seen: now.current.block.asked } });
    const first = index - (index % POCKETS);
    setKept({ first, page: Array.from({ length: POCKETS }, (_, i) => at(now.current.pockets, first + i)) });
  };
  const move = async <Answer extends { ok: boolean }>(from: number, to: number, send: (card: string, other: string | null) => Promise<Answer>): Promise<Answer | null> => {
    const [held, there] = [at(now.current.pockets, from), at(now.current.pockets, to)];
    const [card, other] = [versionOf(held), versionOf(there)];
    if (!held || card === null || there === undefined) return null;
    const n = ++count.current;
    waiting.current++;
    setState((was) => ({ moves: [...was.moves, { n, card, other, held, there, from, to }], seen: null }));
    const answer = await send(card, other);
    waiting.current--;
    const last = waiting.current === 0;
    setState((was) => ({ moves: answer.ok ? was.moves : was.moves.filter((one) => one.n !== n), seen: last ? now.current.block.asked : null }));
    if (last) now.current.block.again();
    return answer;
  };
  return { pockets, move, hold };
}
