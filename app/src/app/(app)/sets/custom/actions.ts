"use server";
import * as customSets from "@/server/custom-sets/custom-sets.ts";
import { action } from "@/server/next.ts";
export const createSet = action(customSets.create);
export const updateSet = action(customSets.update);
export const removeSet = action(customSets.remove);
export const wishMissing = action(customSets.wishMissing);
