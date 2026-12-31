import type { z } from "zod";
import type { Money as Shape } from "@/contracts/values.ts";
import { PriceLimit } from "@/contracts/wishes.ts";

export type Money = z.output<typeof Shape>;

/** Zero is not a price to wait for. */
export const isLimit = (money: Money) => PriceLimit.safeParse(money).success;

export const sameMoney = (a: Money | null, b: Money | null) => a?.amount === b?.amount && a?.currency === b?.currency;
