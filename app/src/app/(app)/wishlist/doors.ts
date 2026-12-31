// The changes of the wishes and of the alerts, for each page that has the heart or the bell of a card.
import type { AlertDoors, WishDoors } from "@/features/wishlist/index.ts";
import { addWish, changeAlert, changeWish, createAlert, oneMoreWish, removeAlert, removeWishes } from "./actions.ts";

export const wishDoors: WishDoors = { onAdd: addWish, onChange: changeWish, onOneMore: oneMoreWish, onRemove: removeWishes };
export const alertDoors: AlertDoors = { onCreate: createAlert, onChange: changeAlert, onRemove: removeAlert };
