"use server";
import * as accounts from "@/server/accounts/accounts.ts";
import { action } from "@/server/next.ts";
import { reset } from "@/server/settings/settings.ts";
export const resetSettings = action(reset);
export const setRegistration = action(accounts.setRegistration);
export const closeAccount = action(accounts.close);
