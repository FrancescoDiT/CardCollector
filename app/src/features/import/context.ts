import { createContext, use, type RefObject } from "react";
import type { cancelImport } from "@/contracts/copies.ts";
import type { chooseCard, confirm, discard, openLeftOut, setColumns } from "@/contracts/imports.ts";
import type { Action } from "@/lib/calls.ts";
import type { Keeper, Seen } from "./keeper.ts";

export type Actions = {
  onColumns: Action<typeof setColumns>;
  onChoose: Action<typeof chooseCard>;
  onConfirm: Action<typeof confirm>;
  onOpenLeftOut: Action<typeof openLeftOut>;
  onDiscard: Action<typeof discard>;
  onCancel: Action<typeof cancelImport>;
};
/** `correct` puts the cursor in the box, once it has its text. `saidRef` is the message of the yes, whose button makes no sense any more after another undo. */
type Import = { keeper: Keeper; seen: Seen; actions: Actions; correct: () => void; saidRef: RefObject<string | number | undefined> };
export const Around = createContext<Import | null>(null);
export function useImport() {
  const around = use(Around);
  if (!around) throw new Error("useImport is only for what is inside ImportScreen");
  return around;
}
