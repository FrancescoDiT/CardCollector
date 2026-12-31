"use server";
import { action } from "@/server/next.ts";
import * as trades from "@/server/trades/trades.ts";
export const leaveOut = action(trades.leaveOut);
export const putBack = action(trades.putBack);
