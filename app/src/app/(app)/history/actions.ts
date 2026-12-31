"use server";
import * as copies from "@/server/copies/copies.ts";
import { action } from "@/server/next.ts";
export const cancelMovement = action(copies.cancelMovement);
export const cancelImport = action(copies.cancelImport);
