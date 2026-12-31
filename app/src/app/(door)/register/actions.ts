"use server";
import { register as registering } from "@/server/accounts/accounts.ts";
import { guestAction } from "@/server/next.ts";
export const register = guestAction(registering);
