import { createContext, use, type RefObject } from "react";
import type { backToArrival, fill, keepOrder, moveCard, one, putIn, remove, takeOut, update } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { create } from "@/contracts/places.ts";
import type { SetDoors } from "@/features/custom-sets/index.ts";
import type { Action } from "@/lib/calls.ts";
import type { useView } from "./use-view.ts";

/** The page of a collection without its cards. */
export type One = OutputOf<typeof one>;

/** The changes that the page of a collection can send. */
export type Doors = {
  onUpdate: Action<typeof update>;
  onRemove: Action<typeof remove>;
  onPutIn: Action<typeof putIn>;
  onTakeOut: Action<typeof takeOut>;
  onFill: Action<typeof fill>;
  onMoveCard: Action<typeof moveCard>;
  onKeepOrder: Action<typeof keepOrder>;
  onBackToArrival: Action<typeof backToArrival>;
  onNewPlace: Action<typeof create>;
  /** For the window of the custom set that it completes. */
  setDoors: SetDoors;
};

type Screen = ReturnType<typeof useView> & {
  collectionId: string;
  doors: Doors;
  /** The panel with the free copies. */
  adding: boolean;
  setAdding: (open: boolean) => void;
  /** Opens the window of a custom set. It is of the whole page, so it stays with its changes also when the collection does not complete that set any more. */
  editSet: (customSetId: string) => void;
  /** Opens the page where the first of these copies is, and gives it the focus. The binder and the table say how. */
  showRef: RefObject<((holdingIds: string[]) => Promise<void>) | null>;
  /** With one game chosen the pockets of the other games are grey, and stay so while the cards change. After a change that gives every card another pocket it is decided again: `decideAgain`. */
  decided: number;
  decideAgain: () => void;
};
export const Around = createContext<Screen | null>(null);
export const useScreen = () => use(Around)!;
