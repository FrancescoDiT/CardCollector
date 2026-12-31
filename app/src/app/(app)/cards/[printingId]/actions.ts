"use server";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import { action } from "@/server/next.ts";
import * as photos from "@/server/photos/photos.ts";
export const removeCopies = action(copies.remove);
export const takeOut = action(collections.takeOut);
export const removePhoto = action(photos.remove);
