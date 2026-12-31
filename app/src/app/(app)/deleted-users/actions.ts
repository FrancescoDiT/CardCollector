"use server";
import * as deletedUsers from "@/server/deleted-users/deleted-users.ts";
import { action } from "@/server/next.ts";
export const reactivateUser = action(deletedUsers.reactivate);
export const eraseUser = action(deletedUsers.erase);
