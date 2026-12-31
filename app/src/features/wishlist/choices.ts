// What is chosen in the page of the wishlist. It is in the address, `?tab=alerts` or `?sort=price&page=2`.
import type { z } from "zod";
import { WishOrder } from "@/contracts/wishes.ts";

export const TABS = ["wishes", "alerts"] as const;
export type Tab = (typeof TABS)[number];
export type Order = z.output<typeof WishOrder>;
export const USUAL: Order = "added";

/** A word of the address that is not right is as if it were not there. */
export const tabIn = (word: string | null): Tab => TABS.find((tab) => tab === word) ?? "wishes";
export const orderIn = (word: unknown): Order => WishOrder.catch(USUAL).parse(word);
