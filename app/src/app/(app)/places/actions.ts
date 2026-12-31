"use server";
import { action } from "@/server/next.ts";
import * as places from "@/server/places/places.ts";
export const createPlace = action(places.create);
export const updatePlace = action(places.update);
export const removePlace = action(places.remove);
