import { useEffect, useRef } from "react";
import { markRead } from "@/app/actions.ts";
import type { InputOf } from "@/contracts/core.ts";
import type { markRead as contract } from "@/contracts/notices.ts";
import { useSender } from "@/lib/calls.ts";

/** Who shows how many lines are to read: the bell. */
const counting = new Set<() => void>();

/** Marks lines as read, from the bell and from every other place that shows them, and the number on the bell is asked again. */
export function useReadLines() {
  const send = useSender(markRead);
  return async (keys: InputOf<typeof contract>["keys"]) => {
    const answer = await send({ keys });
    if (answer.ok) for (const ask of counting) ask();
    return answer;
  };
}

/** Asks again when some lines were read here, and when the window comes back in front: they can have been read on another device. */
export function useCounting(ask: () => void) {
  const now = useRef(ask);
  useEffect(() => { now.current = ask; });
  useEffect(() => {
    const again = () => now.current();
    const back = () => { if (document.visibilityState === "visible") again(); };
    counting.add(again);
    document.addEventListener("visibilitychange", back);
    return () => { counting.delete(again); document.removeEventListener("visibilitychange", back); };
  }, []);
}
