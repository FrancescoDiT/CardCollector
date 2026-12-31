"use client";
import { FolderPlusIcon, MinusIcon, PlusIcon } from "lucide-react";
import type { z } from "zod";
import { AppLink } from "@/components/app/app-link.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { CollectionBrief } from "@/contracts/collections.ts";
import { CoverSwatch } from "@/features/collections/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useBlock, useCounter, useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";
import type { Doors } from "./doors.ts";
import { Labelled, type Holding } from "./row-parts.tsx";

type Brief = z.output<typeof CollectionBrief>;
const NAME = "flex min-w-0 items-center gap-2 text-sm";
const Mark = ({ hue }: { hue: number }) => <CoverSwatch hue={hue} className="h-5 w-4 border-l-[3px]" />;

/** The collections with some of these copies, and the way to move the free ones. */
export function InCollections({ holding, free, takenBy, hasCollections, doors }: { holding: Holding; free: number; takenBy: readonly Brief[]; hasCollections: boolean; doors: Doors }) {
  const t = useT("cardPage");
  const { holdingId, collections: inside } = holding;
  const others = takenBy.filter(({ collectionId }) => !inside.some((one) => one.collectionId === collectionId));
  const offers = free > 0 && (others.length > 0 || !hasCollections);
  return (
    <Labelled label={t("where.title")}>
      <div className="flex flex-wrap items-center gap-2">
        {inside.map((one) => <Inside key={one.collectionId} holdingId={holdingId} one={one} free={free} doors={doors} />)}
        {offers && <PutInMenu holdingId={holdingId} others={others} onPutIn={doors.onPutIn} />}
        {free === 0 ? <span className="text-xs text-muted-foreground">{t("copies.locked")}</span> : inside.length === 0 && !offers && <span className="text-sm">{t("where.none")}</span>}
      </div>
    </Labelled>
  );
}

/** One of them, with its place and the counter of the copies. The last copy goes out as "all of them", and can come back with the undo of its message. */
function Inside({ holdingId, one: { collectionId, name, hue, copies, place }, free, doors: { onPutIn, onTakeOut } }: { holdingId: string; one: Holding["collections"][number]; free: number; doors: Doors }) {
  const t = useT("cardPage.where");
  const noPlace = useT("places")("none");
  const { integer } = useFormat();
  const { value, press } = useCounter(copies, useBlock());
  const full = value - copies >= free;
  const gone = value === 0; // until the page is there without it
  const less = async () => {
    const last = value === 1;
    const answer = await press(-1, onTakeOut, { collectionId, cards: [{ holdingId, quantity: last ? null : 1 }] });
    if (!answer.ok) sayRefused(answer.error);
    else if (last) sayWithUndo(t("out", { copies: answer.data.copies, name }), answer.changeId!);
  };
  const more = async () => {
    const answer = await press(1, onPutIn, { collectionId, cards: [{ holdingId, quantity: 1 }], counter: true });
    if (!answer.ok) sayRefused(answer.error);
  };
  const content = (
    <>
      <Mark hue={hue} />
      <span className="min-w-0 leading-tight">
        <span className="block truncate group-hover:underline">{name}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{place?.name ?? noPlace}</span>
      </span>
    </>
  );
  return (
    <span className="inline-flex max-w-full items-center gap-3 rounded-lg border py-1 pr-1 pl-2.5">
      <AppLink prefetch={false} href={`/collections/${collectionId}`} className={cn(NAME, "group rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50")}>{content}</AppLink>
      <span className="inline-flex shrink-0 items-center gap-1">
        <Button variant="outline" size="icon-xs" aria-label={t("less", { name })} title={t("less", { name })} aria-disabled={gone || undefined} onClick={() => { if (!gone) void less(); }}><MinusIcon /></Button>
        <span aria-live="polite" className="min-w-6 text-center text-sm font-semibold tabular-nums">{integer(value)}</span>
        <Button variant="outline" size="icon-xs" aria-label={t("more", { name })} title={t("more", { name })} aria-disabled={gone || full || undefined} onClick={() => { if (!gone && !full) void more(); }}><PlusIcon /></Button>
      </span>
    </span>
  );
}

/** The other collections that take this card. Each one gets one copy, and then its counter. */
function PutInMenu({ holdingId, others, onPutIn }: { holdingId: string; others: readonly Brief[]; onPutIn: Doors["onPutIn"] }) {
  const t = useT("cardPage.where");
  const send = useSender(onPutIn);
  const [putIn, off] = useOnce(async (collectionId: string) => {
    const answer = await send({ collectionId, cards: [{ holdingId, quantity: 1 }], counter: true });
    if (!answer.ok) sayRefused(answer.error);
    return answer;
  }, useBlock());
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" aria-disabled={off || undefined} />}><FolderPlusIcon />{t("put")}</DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-72 w-auto max-w-[calc(100vw-2rem)] min-w-52">
        {others.map(({ collectionId, name, hue }) => (
          <DropdownMenuItem key={collectionId} disabled={off} onClick={() => void putIn(collectionId)}><Mark hue={hue} /><span className="truncate">{name}</span></DropdownMenuItem>
        ))}
        {others.length === 0 && (
          <>
            <p className="px-1.5 py-1 text-xs text-muted-foreground">{t("empty")}</p>
            <DropdownMenuItem render={<AppLink href="/collections" />}>{t("make")}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
