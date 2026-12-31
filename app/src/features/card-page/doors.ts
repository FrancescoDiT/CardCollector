import type { putIn, takeOut } from "@/contracts/collections.ts";
import type { add, remove } from "@/contracts/copies.ts";
import type { remove as removePhoto } from "@/contracts/photos.ts";
import type { create, putAway } from "@/contracts/places.ts";
import type { Action } from "@/lib/calls.ts";

/** The changes that the owned copies can send. */
export type Doors = {
  onAdd: Action<typeof add>;
  onRemove: Action<typeof remove>;
  onPutIn: Action<typeof putIn>;
  onTakeOut: Action<typeof takeOut>;
  onPutAway: Action<typeof putAway>;
  onNewPlace: Action<typeof create>;
  onRemovePhoto: Action<typeof removePhoto>;
};
