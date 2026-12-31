import { createContext, use } from "react";
import type { z } from "zod";
import type { Days } from "@/components/charts/range-picker.tsx";
import type { VariantId } from "@/contracts/values.ts";

type Id = z.output<typeof VariantId>;

/** What the blocks of the page share. The server draws each one on its own. */
type Screen = {
  printingId: string;
  /** The version of the address, `?variant=7`, for example from a price alert. Null opens the first one that is owned. */
  chosen: string | null;
  choose: (variantId: Id) => void;
  /** Here and not in the prices, so it can be chosen before they arrive. */
  days: Days;
  chooseDays: (days: Days) => void;
};
export const Around = createContext<Screen | null>(null);
export const useScreen = () => use(Around)!;

/** The version on the screen, of the ones that the card has. An address can name one of another card, or one that is gone. */
export function useVersion<Version extends { variantId: Id }>(versions: readonly Version[], first: Id): Version {
  const { chosen } = useScreen();
  return versions.find(({ variantId }) => variantId === chosen) ?? versions.find(({ variantId }) => variantId === first)!;
}
