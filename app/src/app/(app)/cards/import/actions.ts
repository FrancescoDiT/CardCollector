"use server";
import * as imports from "@/server/imports/imports.ts";
import { action } from "@/server/next.ts";
export const setColumns = action(imports.setColumns);
export const chooseCard = action(imports.chooseCard);
export const confirmImport = action(imports.confirm);
export const openLeftOut = action(imports.openLeftOut);
export const discardImport = action(imports.discard);
