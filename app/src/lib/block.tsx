"use client";
// Between a press and what the screen shows after it. Every control that sends a change uses one of the three functions below, or `useMoves` of a binder.
import { useRouter } from "next/navigation";
import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import type { InputOf, Writing } from "@/contracts/core.ts";
import { sender, UNSURE, type Action, type Answer } from "./calls.ts";
import { reread } from "./reread.ts";
import { useSteadyState } from "./steady-state.ts";

/** The block that shows the data of a control. The answer of `useLive` is one, and `Later` gives one to what it shows. `asked` is another one each time that the block is asked for again. */
export type Block = { asked: unknown; old: boolean; error?: unknown };
export const Around = createContext<Block | null>(null);
/** The block around this component. Without one a control would stay off for ever after its first yes. */
export function useBlock() {
  const block = useContext(Around);
  if (!block) throw new Error("useBlock is only for what is inside `Later`, or inside `<Around value={live}>`");
  return block;
}

/**
 * The block shows an answer that was asked for after `seen`, the `asked` of the moment when a change got its yes. To see that the data are new is not
 * enough: an answer asked for after the change before that one can arrive in between, and it does not have the last change.
 */
export const readAfter = (block: Block, seen: unknown) => !block.old && !block.error && block.asked !== seen;

/**
 * One change at a time: `const [send, off] = useOnce(work)`. Until the answer has come another press does nothing, and the control looks off without
 * losing the focus (`aria-disabled`).
 * What goes away with its own change, like the place of a missing card, gives its block too: `useOnce(work, block)`. After a yes it stays off until the
 * block has its new content, because until then the old one is still on the screen. So a screen that uses a contract with `redraws: false` in this way
 * calls `again` of the block. `work` ends with the answer of its change, and does not wait for anything after it.
 */
export function useOnce<Input extends unknown[], Output extends { ok: boolean } | void>(work: (...input: Input) => Promise<Output>, block?: Block) {
  const open = useRef(false); // two presses can come before React has drawn the first one
  const [state, setState] = useState<{ step: "free" | "sent" | "saved"; seen?: unknown }>({ step: "free" });
  const now = useRef(block?.asked);
  useLayoutEffect(() => { now.current = block?.asked; });
  if (state.step === "saved" && (!block || readAfter(block, state.seen))) setState({ step: "free" });
  const off = state.step !== "free";
  const send = async (...input: Input): Promise<Output | undefined> => {
    if (open.current || off) return undefined;
    open.current = true;
    setState({ step: "sent" });
    let answer: Output | undefined;
    try {
      return (answer = await work(...input));
    } finally {
      open.current = false;
      setState(block && answer?.ok ? { step: "saved", seen: now.current } : { step: "free" });
    }
  };
  return [send, off] as const;
}

/**
 * A number with a plus and a minus, the exception to `useOnce`: `const { value, press } = useCounter(row.copies, live)`. Each press is sent, and is
 * counted at once. The answers in the middle have only some of the presses, so the number follows them again only when the last press has its answer
 * and the block was read after it. A refused press is taken off.
 * `press(by, action, input)` sends the change, without `useSender`: after an answer that says nothing sure the same press is the same change only until
 * the block has been read again. From then on the number on the screen is right, and the same press is another change.
 * The last copy is `value + by === 0`, so the screen sends "all of them".
 */
export function useCounter(count: number, block: Block) {
  const [ahead, setAhead] = useSteadyState<{ from: number; by: number; open: number; seen: unknown } | null>(null);
  const senders = useRef(new Map<unknown, unknown>());
  const now = useRef(block.asked);
  const router = useRouter();
  useLayoutEffect(() => { now.current = block.asked; });
  useLayoutEffect(() => { if (ahead === null) senders.current.clear(); }, [ahead]);
  if (ahead?.open === 0 && readAfter(block, ahead.seen)) setAhead(null);
  const value = ahead ? ahead.from + ahead.by : count;
  const press = async <Op extends Writing>(by: number, action: Action<Op>, input: InputOf<Op>): Promise<Answer<Op>> => {
    const send = (senders.current.get(action) ?? sender(action)) as ReturnType<typeof sender<Op>>;
    senders.current.set(action, send);
    setAhead((was) => ({ from: was?.from ?? count, by: (was?.by ?? 0) + by, open: (was?.open ?? 0) + 1, seen: was?.seen ?? null }));
    const answer = await send(input);
    const unsure = !answer.ok && UNSURE.includes(answer.error.code);
    const seen = now.current;
    // After a clear refusal nothing has changed, so nothing has to be read.
    setAhead((was) => was && { ...was, by: answer.ok ? was.by : was.by - by, open: was.open - 1, seen: answer.ok || unsure ? seen : was.seen });
    if (unsure) void reread(router);
    return answer;
  };
  return { value, press };
}
