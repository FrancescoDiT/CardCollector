"use client";
import { HeartIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Wishes } from "@/features/wishlist/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { cn } from "@/lib/utils.ts";
import type { RowProps } from "./checklist.tsx";

/** Adds a missing card to the wishlist, or removes all the wishes that it would fill. `variantId` is null when any version will do. */
export function HeartButton({ row: { printing: { printingId, name: { text: name } }, wishIds }, variantId, collectionId, wishes }: {
  row: Pick<RowProps["row"], "printing" | "wishIds">;
  variantId: string | null;
  /** Where a card that is wished from this page will go. */
  collectionId: string | null;
  wishes: Wishes;
}) {
  const t = useT("sets.wish");
  const n = wishIds.length;
  const [press, off] = useOnce(async () => (n > 0 ? wishes.remove(wishIds, name) : wishes.add({ printingId, variantId, collectionId }, name)), useBlock());
  const label = n > 0 ? t("remove", { n, name }) : t("add", { name });
  return (
    <Button
      variant="outline"
      size={n > 1 ? "sm" : "icon-sm"}
      aria-label={label}
      title={label}
      aria-disabled={off || undefined}
      onClick={() => void press()}
      className={cn("bg-card dark:bg-card", n > 0 && "border-primary text-primary dark:border-primary")}
    >
      <HeartIcon className={cn(n > 0 && "fill-current")} />
      {n > 1 && <span className="tabular-nums">{n}</span>}
    </Button>
  );
}
