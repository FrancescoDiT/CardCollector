"use client";
import { MinusIcon, PlusIcon } from "lucide-react";
import type { z } from "zod";
import { Amount, Price } from "@/components/app/amount.tsx";
import { sayRefused } from "@/components/app/messages.ts";
import { sayWithUndo } from "@/components/app/undo.tsx";
import { Button } from "@/components/ui/button";
import type { copies } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { LocalName } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useBlock, useCounter } from "@/lib/block.tsx";
import { CopyPhotos } from "./copy-photos.tsx";
import type { Doors } from "./doors.ts";
import { FreePlace } from "./free-place.tsx";
import { InCollections } from "./in-collections.tsx";
import { AMOUNTS, Cell, HOLDING, KindOfCopy, Labelled, WHERE, type Holding } from "./row-parts.tsx";

type Copies = OutputOf<typeof copies>;
type Row = Pick<Copies, "takenBy" | "hasCollections"> & { holding: Holding; name: z.output<typeof LocalName>; doors: Doors; onRemove: () => void };

export function HoldingRow({ holding, name, takenBy, hasCollections, doors, onRemove }: Row) {
  const t = useT("cardPage");
  const { integer } = useFormat();
  const { version, lang, condition, averagePaid, value } = holding;
  const { value: copies, press } = useCounter(holding.copies, useBlock());
  const free = holding.free + copies - holding.copies; // the copies of the plus are free from the first moment
  const addOne = async () => {
    const answer = await press(1, doors.onAdd, { variantId: version.variantId, lang, condition, quantity: 1, kind: "purchase" });
    if (answer.ok) sayWithUndo(t("copies.added"), answer.changeId!);
    else sayRefused(answer.error);
  };
  return (
    <li className={HOLDING}>
      <KindOfCopy of={holding} />
      <div className="flex min-w-0 flex-col gap-3">
        <dl className={AMOUNTS}>
          <Cell label={t("copies.quantity")}>
            <span className="inline-flex items-center gap-1">
              <Button variant="outline" size="icon-xs" aria-label={t("copies.less")} title={t("copies.less")} aria-disabled={free === 0 || undefined} onClick={() => { if (free > 0) onRemove(); }}><MinusIcon /></Button>
              <span aria-live="polite" className="min-w-6 text-center font-semibold">{integer(copies)}</span>
              <Button variant="outline" size="icon-xs" aria-label={t("copies.more")} title={t("copies.more")} onClick={() => void addOne()}><PlusIcon /></Button>
            </span>
          </Cell>
          <Cell label={t("copies.free")}>{integer(free)}</Cell>
          <Cell label={t("copies.value")}><Price value={value} /></Cell>
          <Cell label={t("copies.paid")}>{averagePaid === null ? <span className="text-muted-foreground">{t("copies.notRecorded")}</span> : <Amount value={averagePaid} />}</Cell>
        </dl>
        <div className={WHERE}>
          {free > 0 && <FreePlace holding={holding} doors={doors} />}
          <InCollections holding={holding} free={free} takenBy={takenBy} hasCollections={hasCollections} doors={doors} />
          <Labelled label={t("photos.title")}><CopyPhotos of={holding} name={name} onRemove={doors.onRemovePhoto} /></Labelled>
        </div>
      </div>
    </li>
  );
}
