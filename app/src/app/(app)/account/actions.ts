"use server";
import * as accounts from "@/server/accounts/accounts.ts";
import { action } from "@/server/next.ts";
export const changeName = action(accounts.changeName);
export const changePassword = action(accounts.changePassword);
export const deleteAccount = action(accounts.deleteAccount);
export const endSession = action(accounts.endSession);
