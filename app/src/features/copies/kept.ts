// What the page that adds cards remembers as long as the app is open: what stays from one card to the next, and which additions its list shows.
import { useSyncExternalStore } from "react";
import type { z } from "zod";
import type { ArrivalKind } from "@/contracts/values.ts";
import type { ChosenDay } from "./days.ts";

type Kept = {
  kind: z.output<typeof ArrivalKind>;
  day: ChosenDay;
  collectionId: string | null;
  /** The numbers of the first and of the last addition. */
  first: string | null;
  last: string | null;
};
const START: Kept = { kind: "purchase", day: null, collectionId: null, first: null, last: null };

let kept = START;
const listeners = new Set<() => void>();
const listen = (tell: () => void) => { listeners.add(tell); return () => void listeners.delete(tell); };

export const useKept = () => useSyncExternalStore(listen, () => kept, () => START);
export function keep(some: Partial<Kept>) {
  kept = { ...kept, ...some };
  for (const tell of listeners) tell();
}

export const remember = (changeId: string) => keep({ first: kept.first ?? changeId, last: changeId });
/** The server knows an addition for about two days, and an app can stay open longer. Then the list starts from the last one, and without that one either it is empty. */
export const forgetFirst = () => keep(kept.first === kept.last ? { first: null, last: null } : { first: kept.last });
