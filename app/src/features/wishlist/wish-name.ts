import type { z } from "zod";
import type { Wish as Shape } from "@/contracts/wishes.ts";
import { useT } from "@/i18n/use-t.ts";

export type Wish = z.output<typeof Shape>;

/** The name of the card for a button, with the number of the copy when there are more wishes for it. */
export function useWishName({ printing, copy, copies }: Pick<Wish, "printing" | "copy" | "copies">): string {
  const t = useT("wishlist.wish");
  const name = printing.name.text;
  return copies > 1 ? t("named", { name, copy, copies }) : name;
}
