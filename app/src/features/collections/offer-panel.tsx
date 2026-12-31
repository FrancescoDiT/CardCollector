"use client";
// The panel that adds free copies. Its counters only choose, and one button sends everything.
import { XIcon } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Amount, Price } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone } from "@/components/app/bones.tsx";
import { PickOne } from "@/components/app/fields.tsx";
import { Failed, Waiting } from "@/components/app/later.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { MorePages, NextPages } from "@/components/app/next-pages.tsx";
import { SearchField } from "@/components/app/search-field.tsx";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { offer } from "@/contracts/collections.ts";
import type { InputOf, OutputOf } from "@/contracts/core.ts";
import { useT } from "@/i18n/use-t.ts";
import { useOnce } from "@/lib/block.tsx";
import { useSender } from "@/lib/calls.ts";
import { pressedWithFinger } from "@/lib/finger.ts";
import { useLive } from "@/lib/live.tsx";
import { worthOf } from "@/lib/typed-money.ts";
import { CardCell, CardCellBones, type Offered } from "./card-cell.tsx";
import { Counter } from "./inside.tsx";
import { setIn } from "./limits.ts";
import { useScreen, type One } from "./screen.ts";

type Answer = OutputOf<typeof offer>;
type Order = Answer["order"];
const ORDERS: readonly Order[] = ["value", "name", "number", "recent"];
/** The chosen copies by kind, with the price of one. */
type Picked = ReadonlyMap<string, { copies: number; price: string | null }>;
type Pick = (row: Offered, copies: number) => void;
const NONE: Picked = new Map();
const copiesOf = (picked: Picked) => [...picked.values()].reduce((sum, { copies }) => sum + copies, 0);

export function OfferPanel({ collection }: { collection: One }) {
  const t = useT("collections.offer");
  const { collectionId, name } = collection;
  const { adding, setAdding, doors, showRef } = useScreen();
  const putIn = useSender(doors.onPutIn);
  // Here and not in the panel, so that closing it does not cost the whole choice.
  const [picked, setPicked] = useState<Picked>(NONE);
  const added = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const reminder = useRef<string | number | null>(null);
  const n = copiesOf(picked);

  const [add, off] = useOnce(async () => {
    const answer = await putIn({ collectionId, cards: [...picked].map(([holdingId, { copies }]) => ({ holdingId, quantity: copies })) });
    if (!answer.ok) {
      sayRefused(answer.error);
      return answer;
    }
    setPicked(NONE);
    sayWithUndo(t("added", { n: answer.data.copies, name }), answer.changeId!);
    added.current = true;
    setAdding(false);
    void showRef.current?.(answer.data.show);
    return answer;
  });
  const latest = useRef(add);
  useEffect(() => { latest.current = add; });
  useEffect(() => { if (adding && reminder.current !== null) toast.dismiss(reminder.current); }, [adding]);

  /** Closing is not adding. Who thought so reads it here. */
  const onOpenChange = (open: boolean) => {
    if (off) return; // the answer closes it
    setAdding(open);
    if (!open && n > 0) reminder.current = toast(t("waiting", { n, name }), { duration: 12_000, action: { label: t("addNow"), onClick: () => void latest.current() } });
  };
  return (
    <Sheet open={adding} onOpenChange={onOpenChange}>
      <SheetContent
        ref={panel}
        showCloseButton={false}
        // With a finger the search would open the keyboard over the cards.
        initialFocus={() => (pressedWithFinger() ? panel.current : (panel.current?.querySelector<HTMLElement>("input[type=search]") ?? true))}
        // The card that has come in takes it by itself. The button that opened the panel can be gone with the first one.
        finalFocus={() => {
          const was = added.current;
          added.current = false;
          return !was;
        }}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
      >
        <Choice collection={collection} picked={picked} onPick={setPicked} off={off} onAdd={() => void add()} />
        <Close />
      </SheetContent>
    </Sheet>
  );
}

function Close() {
  const label = useT("common.action")("close");
  return <SheetClose render={<Button variant="ghost" size="icon-sm" className="absolute top-3 right-3" aria-label={label} title={label} />}><XIcon /></SheetClose>;
}

function Choice({ collection: { collectionId, name, takes }, picked, onPick, off, onAdd }: {
  collection: One;
  picked: Picked;
  onPick: (change: (now: Picked) => Picked) => void;
  off: boolean;
  onAdd: () => void;
}) {
  const t = useT("collections");
  const words = useT("common.action");
  const { asked: { game } } = useScreen();
  const set = setIn(takes);
  const [typed, type] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);
  const [order, setOrder] = useState<Order>(set ? "number" : "value");
  const input: InputOf<typeof offer> = { collectionId, game, search, order };
  const asks = JSON.stringify(input);
  // Other results start again from the first page.
  const [open, setOpen] = useState({ asks, pages: 1 });
  const pages = open.asks === asks ? open.pages : 1;
  const { data, error, old, again } = useLive(offer, input);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (list.current) list.current.scrollTop = 0; }, [asks]);

  const pick: Pick = useCallback(({ holdingId, price }, copies) => onPick((now) => {
    const next = new Map(now);
    if (copies > 0) next.set(holdingId, { copies, price });
    else next.delete(holdingId);
    return next;
  }), [onPick]);
  const rows = (answer: Answer) => answer.items.map((row) => <OfferRow key={row.holdingId} row={row} chosen={picked.get(row.holdingId)?.copies ?? 0} onPick={pick} />);
  const field = () => list.current?.closest("[data-slot=sheet-content]")?.querySelector<HTMLElement>("input[type=search]");
  const clear = () => { if (!pressedWithFinger()) field()?.focus(); };
  const n = copiesOf(picked);
  const worth = worthOf([...picked.values()].flatMap(({ copies, price }) => (price === null ? [] : [{ copies, price }])));
  return (
    <>
      <SheetHeader className="pr-12">
        <SheetTitle className="leading-snug wrap-anywhere">{set ? t("offer.setTitle", { set }) : t("offer.title")}</SheetTitle>
        <SheetDescription className="wrap-anywhere">{t(set ? "offer.setText" : "offer.text", { name })}</SheetDescription>
      </SheetHeader>
      {data?.free === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("offer.none")}</EmptyTitle>
            <EmptyDescription>{t(data.owned ? "offer.noneText" : set ? "offer.noneOwnedSet" : "offer.noneOwned")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent><AppLink href="/cards/add" className={buttonVariants()}>{words("add")}</AppLink></EmptyContent>
        </Empty>
      ) : (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-2 border-b px-4 pb-3">
            <SearchField value={typed} onChange={type} label={t(takes.kind === "set" ? "search.oneSet" : "search.label")} className="sm:max-w-md sm:min-w-64 sm:flex-1" />
            <PickOne label={t("order.label")} value={order} onChange={setOrder} options={ORDERS.map((value) => ({ value, label: t(`order.${value === "number" && takes.kind === "customSet" ? "set" : value}`) }))} className="w-fit" />
          </div>
          <div ref={list} data-old={(old && data !== null) || undefined} className="later min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
            {error && <Failed code={error.code} again={again} />}
            {!data ? !error && <Waiting><OfferBones /></Waiting> : data.total === 0 ? (
              <Empty>
                <EmptyHeader><EmptyTitle>{t("search.none")}</EmptyTitle><EmptyDescription className="wrap-anywhere">{t("search.noneText", { query: search })}</EmptyDescription></EmptyHeader>
                <EmptyContent><Button variant="outline" onClick={() => { type(""); field()?.focus(); }}>{words("clearSearch")}</Button></EmptyContent>
              </Empty>
            ) : (
              <>
                <ul className="divide-y">
                  {rows(data)}
                  <NextPages contract={offer} input={input} open={pages} bones={<li><OfferBones /></li>}>{rows}</NextPages>
                </ul>
                <div className="pb-6"><MorePages total={data.total} open={pages} onMore={() => setOpen({ asks, pages: pages + 1 })} byItself /></div>
              </>
            )}
          </div>
          <SheetFooter className="flex-row flex-wrap items-center justify-between border-t">
            <div aria-live="polite" className="flex min-h-7 items-center gap-2 text-sm text-muted-foreground">
              {n === 0 ? t("offer.nothing") : (
                <>
                  <span><span className="font-medium text-foreground">{t("offer.chosen", { n })}</span>{Number(worth) > 0 && <>, <Amount value={worth} /></>}</span>
                  <Button variant="ghost" size="sm" onClick={() => { onPick(() => NONE); clear(); }}>{t("offer.clear")}</Button>
                </>
              )}
            </div>
            <Button className="w-full sm:w-auto" disabled={n === 0} aria-disabled={off || undefined} onClick={onAdd}>{t("offer.add", { n })}</Button>
          </SheetFooter>
        </>
      )}
    </>
  );
}

/** There can be hundreds, and a press on the plus must answer at once: only the row that changes is drawn again. */
const OfferRow = memo(function OfferRow({ row, chosen, onPick }: { row: Offered; chosen: number; onPick: Pick }) {
  const t = useT("collections.offer");
  const { price, free, place, note } = row;
  const value = Math.min(chosen, free);
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <CardCell copy={row}>
        {/* Where to go and take them. */}
        {place && <p className="line-clamp-1 text-[11px] text-muted-foreground">{[place, note].filter(Boolean).join(", ")}</p>}
      </CardCell>
      <div className="flex shrink-0 items-center gap-3">
        <span className="flex flex-col items-end text-xs">
          <Price value={price} className={price === null ? undefined : "text-sm font-medium"} />
          <span className="text-muted-foreground tabular-nums">{t("free", { n: free - value })}</span>
        </span>
        <Counter value={value} max={free} name={row.printing.name.text} onChange={(by) => onPick(row, value + by)} />
      </div>
    </li>
  );
});

const OfferBones = () => (
  <div aria-hidden className="divide-y">
    {Array.from({ length: 12 }, (_, i) => (
      <div key={i} className="flex items-center justify-between gap-3 py-2.5">
        <div className="min-w-0 flex-1"><CardCellBones /></div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="flex flex-col items-end gap-2"><Bone className="h-3.5 w-14" /><Bone className="h-3 w-10" /></span>
          <Bone className="h-8.5 w-23 rounded-lg" />
        </div>
      </div>
    ))}
  </div>
);
