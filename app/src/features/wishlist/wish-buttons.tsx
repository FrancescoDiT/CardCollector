"use client";
import { CopyPlusIcon, PackageCheckIcon, PencilIcon, XIcon } from "lucide-react";
import { AppLink } from "@/components/app/app-link.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { followWish } from "@/features/copies/index.ts";
import { useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { cn } from "@/lib/utils.ts";
import type { Wishes } from "./use-wishes.tsx";
import { useWishName, type Wish } from "./wish-name.ts";

export function WishButtons({ wish, wishes }: { wish: Wish; wishes: Wishes }) {
  const t = useT("wishlist.wish");
  const words = useT("common.action");
  const name = useWishName(wish);
  const [more, adding] = useOnce(() => wishes.oneMore(wish));
  const [remove, removing] = useOnce(() => wishes.remove([wish.wishId], wish.printing.name.text), useBlock());
  return (
    // Under small cards the longest word needs the room of its icon.
    <div className="@container">
      <div className="flex flex-wrap gap-1.5">
        <AppLink
          prefetch={false}
          href={`/cards/add?wish=${wish.wishId}`}
          onClick={followWish}
          aria-label={t("gotLabel", { name })}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 grow basis-28")}
        >
          <PackageCheckIcon />
          <span className="truncate">{t("got")}</span>
        </AppLink>
        <div className="flex min-w-0 grow basis-36 gap-1">
          <Button variant="outline" size="sm" className="min-w-0 flex-1 px-1.5 @max-[9.1rem]:px-0.5 @max-[9.1rem]:[&_svg]:hidden" aria-label={t("editLabel", { name })} onClick={() => wishes.edit(wish.wishId, wish)}>
            <PencilIcon />
            <span className="truncate">{words("edit")}</span>
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={t("more", { name })} title={t("more", { name })} aria-disabled={adding || undefined} onClick={() => void more()}><CopyPlusIcon /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={t("remove", { name })} title={t("remove", { name })} aria-disabled={removing || undefined} onClick={() => void remove()}><XIcon /></Button>
        </div>
      </div>
    </div>
  );
}
