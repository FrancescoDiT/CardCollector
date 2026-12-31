// The window of a custom set, for each page that opens it.
import type { SetDoors } from "@/features/custom-sets/index.ts";
import { createSet, updateSet } from "./actions.ts";

export const setDoors: SetDoors = { onCreate: createSet, onUpdate: updateSet };
