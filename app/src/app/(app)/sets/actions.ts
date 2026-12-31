"use server";
import { action } from "@/server/next.ts";
import * as notices from "@/server/notices/notices.ts";
import * as sets from "@/server/sets/sets.ts";
export const remind = action(sets.remind);
export const wishMissing = action(sets.wishMissing);
export const createCalendar = action(notices.createCalendar);
export const replaceCalendar = action(notices.replaceCalendar);
export const removeCalendar = action(notices.removeCalendar);
