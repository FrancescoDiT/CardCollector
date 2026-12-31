import "server-only";
import { operations } from "../all.ts";
import { defineUndo } from "../operation.ts";

export const undo = defineUndo(operations);
