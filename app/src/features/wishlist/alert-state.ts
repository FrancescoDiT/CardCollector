import type { z } from "zod";
import type { Alert as Shape, AlertState } from "@/contracts/wishes.ts";

export type Alert = z.output<typeof Shape>;
export type State = z.output<typeof AlertState>;

/** One that was reached has been switched off by the check of the prices, so it is told once. */
export const isOn = (state: State) => state === "waiting" || state === "noPrice";
