"use client";
import { FolderMinusIcon, PlusIcon } from "lucide-react";
import { memo } from "react";
import { Amount, Price } from "@/components/app/amount.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useBlock, useOnce } from "@/lib/block.tsx";
import { timesCopies } from "@/lib/typed-money.ts";
import { cn } from "@/lib/utils.ts";
import { CardCell, type Copies, type Missing } from "./card-cell.tsx";
import { Counter, useFillPlace, useInside, useTakeOut } from "./inside.tsx";

/** A row takes the focus when its card has just come in. On a phone the messages cover the end of the screen. */
const ROW = "scroll-mt-24 scroll-mb-44 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid md:scroll-mb-24";
const SET = "hidden max-w-60 truncate pr-6 text-muted-foreground lg:table-cell";
const AMOUNT = "hidden text-right sm:table-cell";

/** The copies of one kind. A row stays where it is while its number changes, so a second press changes the same one. */
export const CopiesRow = memo(function CopiesRow({ row }: { row: Copies }) {
  const t = useT("collections.table");
  const { integer } = useFormat();
  const { holdingId, printing, copies, price } = row;
  const name = printing.name.text;
  const { value: inside, left, change } = useInside(row, name);
  const takeOut = useTakeOut();
  const [send, off] = useOnce(() => takeOut(name, [holdingId]), useBlock());
  const gone = inside === 0; // until the table is there without it
  // The server rounds the whole row once. Between a press and its answer the number is ahead, and the amount with it.
  const value = price === null || inside === copies ? row.value : timesCopies(price, inside);
  return (
    <TableRow data-holding={holdingId} tabIndex={-1} className={ROW}>
      <TableCell className="w-full pl-3 whitespace-normal sm:min-w-52">
        <CardCell copy={row} link>
          {/* On a phone the two amounts are under the name. */}
          <p className="text-xs sm:hidden">
            <Price value={price} />
            {value !== null && inside > 1 && <span className="text-muted-foreground tabular-nums"> × {integer(inside)} = <Amount value={value} /></span>}
          </p>
        </CardCell>
      </TableCell>
      <TableCell className={SET}><Name of={printing.set.name} /></TableCell>
      <TableCell className={AMOUNT}><Price value={price} /></TableCell>
      <TableCell>
        <div className="flex flex-col items-center gap-0.5">
          <Counter value={inside} max={inside + left} name={name} off={gone || off} onChange={change} />
          <span className="text-[11px] text-muted-foreground">{t("free", { n: left })}</span>
        </div>
      </TableCell>
      <TableCell className={cn(AMOUNT, "font-medium")}><Price value={value} /></TableCell>
      <TableCell className="pr-3 text-right">
        <Button variant="ghost" size="sm" aria-label={t("takeOutOf", { name })} title={t("takeOut")} aria-disabled={gone || off || undefined} onClick={() => { if (!gone) void send(); }}>
          <FolderMinusIcon />
          <span className="hidden lg:inline">{t("takeOut")}</span>
        </Button>
      </TableCell>
    </TableRow>
  );
});

/** The empty place of a card that is still missing. `sets` writes also its set, for places of different ones. */
export const MissingRow = memo(function MissingRow({ row: { printing, rarityTells, free, elsewhere, lowest }, sets }: { row: Missing; sets: boolean }) {
  const t = useT("collections.table");
  const inside = elsewhere && t("inside", { collection: elsewhere });
  const from = lowest === null ? <Price value={null} /> : <>{t("from")} <Amount value={lowest} /></>;
  return (
    <TableRow tabIndex={-1} className={cn(ROW, "bg-muted/30 text-muted-foreground")}>
      <TableCell className="w-full pl-3 whitespace-normal sm:min-w-52">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="flex aspect-[63/88] w-9 shrink-0 items-center overflow-hidden rounded-sm border border-dashed border-muted-foreground/60"><CardArt card={printing} size="small" dimmed /></span>
          <div className="min-w-0">
            <CardLink card={printing} className="line-clamp-2 text-sm font-medium" />
            <CodeLine card={printing}>{rarityTells && printing.rarity && <span>{printing.rarity.name}</span>}</CodeLine>
            <p className="text-xs sm:hidden">{from}</p>
          </div>
        </div>
      </TableCell>
      <TableCell className={SET}>{sets && <Name of={printing.set.name} />}</TableCell>
      <TableCell className={AMOUNT}>{from}</TableCell>
      <TableCell className="text-center text-xs">
        <span className="block font-medium">{t("missing")}</span>
        {inside && <span className="mx-auto block max-w-28 truncate" title={inside}>{inside}</span>}
      </TableCell>
      <TableCell className="hidden sm:table-cell" />
      <TableCell className="pr-3 text-right">{free && <Fill name={printing.name.text} holdingId={free} />}</TableCell>
    </TableRow>
  );
});

function Fill({ name, holdingId }: { name: string; holdingId: string }) {
  const t = useT("collections.table");
  const fill = useFillPlace();
  const [send, off] = useOnce(() => fill(name, holdingId), useBlock());
  return (
    <Button variant="outline" size="sm" className="text-foreground" aria-label={t("addOf", { name })} title={t("addOf", { name })} aria-disabled={off || undefined} onClick={() => void send()}>
      <PlusIcon />
      <span className="hidden lg:inline">{t("add")}</span>
    </Button>
  );
}
