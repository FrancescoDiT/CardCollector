"use client";
import { HeartIcon } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { z } from "zod";
import { WordBone } from "@/components/app/bones.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { MorePages, NextPages } from "@/components/app/next-pages.tsx";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import type { PrintingBrief } from "@/contracts/cards-in-common.ts";
import type { InputOf } from "@/contracts/core.ts";
import { list } from "@/contracts/wishes.ts";
import { useT } from "@/i18n/use-t.ts";
import { changeAddress } from "@/lib/address-choice.ts";
import { Around, useBlock, useOnce } from "@/lib/block.tsx";
import { useLive } from "@/lib/live.tsx";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { cn } from "@/lib/utils.ts";
import { USUAL } from "./choices.ts";
import type { WishDoors } from "./doors.ts";
import { TypedPrice } from "./typed-price.tsx";
import { useWishes, type Wishes } from "./use-wishes.tsx";
import { WishButtons } from "./wish-buttons.tsx";
import { isOpen, WishDetails } from "./wish-details.tsx";
import type { Wish } from "./wish-name.ts";

/** In the page of a card: adds a wish for the version on the screen, or opens the wishes that are already there. `variantId` is null when the card has only one. */
export function WishHeart({ card, variantId, wished, doors }: { card: z.output<typeof PrintingBrief>; variantId: string | null; wished: number; doors: WishDoors }) {
  const t = useT("wishlist.heart");
  const wishes = useWishes(doors);
  const [open, setOpen] = useState(false);
  const [add, adding] = useOnce(() => wishes.add({ printingId: card.printingId, variantId }, card.name.text), useBlock());
  // The list closed with its last wish: the next one must not open it again.
  if (open && wished === 0) setOpen(false);
  // Back from "I got it" the page has to show the version of now, and it opens on the one of its address.
  const keepVersion = (event: MouseEvent) => { if (variantId && (event.target as Element).closest("a")) changeAddress({ variant: variantId }); };
  return (
    <>
      {/* One button for both, so it keeps the keyboard when the first wish is added and when the last one goes. */}
      <Popover open={open && wished > 0} onOpenChange={(next) => (next && wished === 0 ? void add() : setOpen(next))}>
        <PopoverTrigger render={<Button variant="outline" />} aria-disabled={adding || undefined} {...(wished === 0 && { "aria-haspopup": undefined, "aria-expanded": undefined })}>
          <HeartIcon className={cn(wished > 0 && "fill-current")} />
          {wished > 0 ? t("on", { n: wished }) : t("add")}
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-[min(30rem,70vh)] w-[min(22rem,calc(100vw-1.5rem))] gap-0 overflow-y-auto p-3" onClickCapture={keepVersion}>
          <PopoverTitle className="font-semibold">{t("title")}</PopoverTitle>
          <CardWishes printingId={card.printingId} wishes={{ ...wishes, edit: (...one) => { setOpen(false); wishes.edit(...one); } }} />
        </PopoverContent>
      </Popover>
      {wishes.window}
    </>
  );
}

function CardWishes({ printingId, wishes }: { printingId: string; wishes: Wishes }) {
  const input: InputOf<typeof list> = { game: null, order: USUAL, printingId, page: 1 };
  const live = useLive(list, input);
  const [open, setOpen] = useState(1);
  const area = useKeptFocus<HTMLDivElement>();
  const { data, error, again } = live;
  const rows = ({ items }: { items: Wish[] }) => items.map((wish) => <li key={wish.wishId} tabIndex={-1} className="py-3 outline-none"><WishRow wish={wish} wishes={wishes} /></li>);
  return (
    <div ref={area} tabIndex={-1} className="mt-1 -mb-3 outline-none">
      {data ? (
        <Around value={live}>
          <ul className="divide-y">
            {rows(data)}
            <NextPages contract={list} input={input} open={open} bones={null}>{rows}</NextPages>
          </ul>
          <MorePages total={data.total} open={open} onMore={() => setOpen(open + 1)} />
        </Around>
      ) : error ? <Failed code={error.code} again={again} /> : <Waiting><p className="py-3 text-sm"><WordBone chars={24} /></p></Waiting>}
    </div>
  );
}

function WishRow({ wish, wishes }: { wish: Wish; wishes: Wishes }) {
  const t = useT("wishlist.wish");
  const kinds = useT("common.kind");
  const { copy, copies, limit, kind, paid, collection, note } = wish;
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2 text-sm">
        {copies > 1 && <span className="font-medium">{t("copy", { copy, copies })}</span>}
        <span className="collector-line flex flex-wrap items-center gap-x-1.5 text-xs">{isOpen(wish) ? t("open") : <WishDetails wish={wish} />}</span>
      </p>
      {limit && <p className="text-xs text-muted-foreground">{t("limit")} <TypedPrice value={limit} className="text-foreground" /></p>}
      {kind && <p className="text-xs text-muted-foreground">{t("kind")} <span className="text-foreground">{kinds(kind)}</span></p>}
      {paid && <p className="text-xs text-muted-foreground">{t("paid")} <TypedPrice value={paid} className="text-foreground" /></p>}
      {collection && <p className="truncate text-xs text-muted-foreground">{t("goes", { name: collection.name })}</p>}
      {note && <p className="line-clamp-2 text-xs wrap-break-word text-muted-foreground">{note}</p>}
      <div className="mt-2"><WishButtons wish={wish} wishes={wishes} /></div>
    </>
  );
}
