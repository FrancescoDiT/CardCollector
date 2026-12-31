"use server";
import { add } from "@/server/copies/copies.ts";
import { action } from "@/server/next.ts";
export const addCopies = action(add);
