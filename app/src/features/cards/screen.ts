import { createContext, use, type RefObject } from "react";
import type { z } from "zod";
import type { binder, changeFilter, list, removeFilter, renameFilter, savedFilters, saveFilter } from "@/contracts/cards.ts";
import type { putIn } from "@/contracts/collections.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { create, putAway } from "@/contracts/places.ts";
import type { CardView } from "@/contracts/values.ts";
import type { Action } from "@/lib/calls.ts";
import type { Drawn } from "@/lib/live.tsx";
import type { CardList } from "./use-card-list.ts";
import type { Selection } from "./use-selection.ts";

/** The changes that this page can send. */
export type Doors = {
  onSave: Action<typeof saveFilter>;
  onRename: Action<typeof renameFilter>;
  onChange: Action<typeof changeFilter>;
  onRemove: Action<typeof removeFilter>;
  onPutIn: Action<typeof putIn>;
  onPutAway: Action<typeof putAway>;
  onNewPlace: Action<typeof create>;
};

/** What every answer has around its cards. */
export type Totals = Pick<OutputOf<typeof list>, "filters" | "gone" | "names" | "summary" | "empty">;
export type CardsAnswer = OutputOf<typeof list>;
export type BinderAnswer = OutputOf<typeof binder>;
export type Saved = Drawn<typeof savedFilters>;
export type Question = CardList["question"];
export type View = z.output<typeof CardView>;

type Screen = Omit<CardList, "forget"> & {
  doors: Doors;
  view: View;
  /** The newest answer. Null before the first one. */
  totals: Totals | null;
  /** Every answer is told here, with the question that it answers. */
  tell: (answer: Totals, question: Question) => void;
  tellSaved: (saved: Saved) => void;
  selection: Selection;
  /** The button that starts and ends the selection. */
  selectButton: RefObject<HTMLButtonElement | null>;
};
export const Around = createContext<Screen | null>(null);
export const useScreen = () => use(Around)!;
