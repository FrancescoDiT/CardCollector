"use client";
import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Price } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, CardBone, WordBone, widthOf } from "@/components/app/bones.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardHover } from "@/components/cards/card-hover.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import type { change } from "@/contracts/wishes.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { LimitField } from "./limit-field.tsx";
import { TypedPrice } from "./typed-price.tsx";
import type { Wishes } from "./use-wishes.tsx";
import { WishButtons } from "./wish-buttons.tsx";
import { WishDetails } from "./wish-details.tsx";
import { useWishName, type Wish } from "./wish-name.ts";

/** One copy still to get. The card opens on the version of the price that is written here. */
export function WishTile({ wish, wishes, onChange }: { wish: Wish; wishes: Wishes; onChange: Action<typeof change> }) {
  const t = useT("wishlist.wish");
  const kinds = useT("common.kind");
  const { integer } = useFormat();
  const { printing, copy, copies, variantId, shown, kind, paid, collection, note, owned } = wish;
  const cheapest = variantId === null && shown.version !== null && shown.price !== null;
  return (
    // It gets the keyboard when one of its buttons goes away.
    <article tabIndex={-1} aria-label={useWishName(wish)} className="flex min-w-0 flex-col outline-none">
      <AppLink prefetch={false} href={`/cards/${printing.printingId}?variant=${shown.variantId}`} className="block min-w-0 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
        <CardHover shiny={(variantId !== null && shown.version !== null && shown.version.finish !== "normal") || (printing.rarity?.tier ?? 1) >= 4}><CardArt card={printing} /></CardHover>
        <span className="mt-2 block truncate text-sm font-medium"><Name of={printing.name} /></span>
        <CodeLine card={printing}>{copies > 1 && <span className="ml-auto shrink-0 font-medium text-foreground">{t("copy", { copy, copies })}</span>}</CodeLine>
        <span className="collector-line flex flex-wrap items-center gap-x-1.5 text-xs empty:hidden"><WishDetails wish={wish} /></span>
      </AppLink>

      <dl className="mt-2 text-sm">
        <Fact label={t(cheapest ? "todayFrom" : "today")}><Price value={shown.price} className="font-medium" /></Fact>
        <Fact label={t("limit")}><LimitField wish={wish} onChange={onChange} /></Fact>
        {kind && <Fact label={t("kind")}><span className="text-xs">{kinds(kind)}</span></Fact>}
        {paid && <Fact label={t("paid")}><TypedPrice value={paid} /></Fact>}
      </dl>
      <Closeness wish={wish} />
      {owned > 0 && <p className="text-xs text-muted-foreground">{t("owned", { n: integer(owned) })}</p>}
      {collection && <p className="truncate text-xs text-muted-foreground" title={collection.name}>{t("goes", { name: collection.name })}</p>}
      {note && <p className="mt-1 line-clamp-2 text-xs wrap-break-word text-muted-foreground" title={note}>{note}</p>}

      <div className="mt-auto pt-3"><WishButtons wish={wish} wishes={wishes} /></div>
    </article>
  );
}

/** How far the price of today is from the limit. */
function Closeness({ wish: { within, limit, over } }: { wish: Wish }) {
  const t = useT("wishlist.wish");
  const { share } = useFormat();
  if (within) return <p className="mt-1 flex items-center gap-1 text-xs font-medium text-positive"><CheckIcon aria-hidden className="size-3.5 shrink-0" />{t("within")}</p>;
  // Never "0% above" for a price that is a few cents over.
  return <p className="mt-1 text-xs text-muted-foreground">{limit === null ? t("noLimit") : over === null ? t("noPrice") : t("over", { share: share(Math.max(0.01, over)) })}</p>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="max-w-full">{children}</dd>
    </div>
  );
}

/** A wish still on its way, line by line as tall as the real one. */
export function WishBone({ i }: { i: number }) {
  return (
    <div aria-hidden className="min-w-0">
      <CardBone className="mb-2" />
      <Bone className="my-0.75 h-3.5" style={{ width: widthOf(i) }} />
      <Bone className="my-0.5 h-3 w-1/2" />
      <div className="mt-2">
        {[0, 1].map((line) => <div key={line} className="flex h-6 items-center justify-between"><Bone className="h-3 w-1/4" /><Bone className="h-3 w-1/3" /></div>)}
      </div>
      <span className="mt-1 block text-xs"><WordBone chars={14} /></span>
      <div className="flex flex-wrap gap-1.5 pt-3">
        <Bone className="h-7 grow basis-28" />
        <div className="flex grow basis-36 gap-1"><Bone className="h-7 flex-1" /><Bone className="size-7" /><Bone className="size-7" /></div>
      </div>
    </div>
  );
}
