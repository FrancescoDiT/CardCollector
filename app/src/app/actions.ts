"use server";
// The Server Actions that every page uses. The others are beside their page.
import { signIn as signingIn, signOut as signingOut } from "@/server/accounts/accounts.ts";
import { undo } from "@/server/changes/changes.ts";
import { action, guestAction } from "@/server/next.ts";
import { markRead as markingRead } from "@/server/notices/notices.ts";
import { change } from "@/server/settings/settings.ts";
export const undoChange = action(undo);
export const changeSettings = action(change);
export const signIn = guestAction(signingIn);
export const signOut = guestAction(signingOut);
export const markRead = action(markingRead);
