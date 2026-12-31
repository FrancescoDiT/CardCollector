import { useCallback, useState } from "react";
import type { z } from "zod";
import { MAX_SELECTED, type HoldingId } from "@/contracts/values.ts";

type Id = z.output<typeof HoldingId>;

/** The rows chosen in the grid and in the table. They stay when the filters change, and are never more than one request can name. */
export function useSelection() {
  const [on, setOn] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<Id>>(new Set());
  const toggle = useCallback(
    (id: Id) =>
      setChosen((now) => {
        const next = new Set(now);
        if (!next.delete(id) && next.size < MAX_SELECTED) next.add(id);
        return next;
      }),
    [],
  );
  const add = (ids: readonly Id[]) => setChosen((now) => new Set([...new Set([...now, ...ids])].slice(0, MAX_SELECTED)));
  const clear = () => setChosen(new Set());
  const stop = () => { setOn(false); clear(); };
  return { on, chosen, full: chosen.size >= MAX_SELECTED, start: () => setOn(true), stop, toggle, add, clear };
}
export type Selection = ReturnType<typeof useSelection>;
