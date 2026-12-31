import type { add, change, changeAlert, createAlert, oneMore, remove, removeAlert } from "@/contracts/wishes.ts";
import type { Action } from "@/lib/calls.ts";

/** The changes of the wishes, for every page that has a heart. */
export type WishDoors = { onAdd: Action<typeof add>; onChange: Action<typeof change>; onOneMore: Action<typeof oneMore>; onRemove: Action<typeof remove> };
/** The changes of the price alerts. */
export type AlertDoors = { onCreate: Action<typeof createAlert>; onChange: Action<typeof changeAlert>; onRemove: Action<typeof removeAlert> };
