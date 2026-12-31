import { useState } from "react";
import type { InputOf, Reading } from "@/contracts/core.ts";
import { useBlock, type Block } from "@/lib/block.tsx";
import { useLive, type Drawn } from "@/lib/live.tsx";

/**
 * `useLive` for what is inside `Later` and starts from the answer that the server has drawn. After a change that answer is replaced by the block, not by the
 * reading, so the content is old until both have the new one. A control inside `<Around value={…}>` waits for it.
 */
export function useLiveBlock<Op extends Reading>(contract: Op, input: InputOf<Op>, drawn?: Drawn<Op>) {
  const block = useBlock();
  const live = useLive(contract, input, drawn);
  return { ...live, old: live.old || block.old };
}

/** A choice as it was when what is on the screen was asked for. The words around the numbers follow it, or for a moment "1 of 4 cards" would say "1 of 4 versions". */
export function useAsAnswered<Choice extends string>(choice: Choice, { old, error }: Pick<Block, "old" | "error">): Choice {
  const [answered, setAnswered] = useState(choice);
  const now = old || error ? answered : choice;
  if (now !== answered) setAnswered(now);
  return now;
}
