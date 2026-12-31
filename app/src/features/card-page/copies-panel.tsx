"use client";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { LeftOut, TotalAmount } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Bone, WordBone, WordsBone } from "@/components/app/bones.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { copies, head } from "@/contracts/card-page.ts";
import type { OutputOf } from "@/contracts/core.ts";
import { RemoveWindow } from "@/features/copies/index.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { cn } from "@/lib/utils.ts";
import type { Doors } from "./doors.ts";
import { HoldingRow } from "./holding-row.tsx";
import { PastPhotos } from "./past-photos.tsx";
import { AMOUNTS, Cell, HOLDING, Labelled, WHERE, type Holding } from "./row-parts.tsx";
import { useScreen } from "./screen.ts";

type Data = OutputOf<typeof copies>;
type Printing = OutputOf<typeof head>["printing"];

/** The owned copies of the card, one row for each version, language and condition. */
export function CopiesPanel({ printing, data, doors }: { printing: Printing; data: Data; doors: Doors }) {
  const t = useT("cardPage.copies");
  const { integer } = useFormat();
  const area = useKeptFocus<HTMLDivElement>();
  // Here and not in the row, which goes away with its last copy.
  const [removing, setRemoving] = useState<{ holdingId: Holding["holdingId"]; open: boolean } | null>(null);
  const { holdings, past, value, takenBy, hasCollections } = data;
  return (
    <Panel
      title={t("title")}
      description={holdings.length > 0 && <>{t("summary", { copies: data.copies, free: integer(data.free) })} · <TotalAmount total={value} className="font-medium text-foreground" /></>}
      action={holdings.length > 0 && <AddAnother />}
    >
      <div ref={area} tabIndex={-1} role="region" aria-label={t("title")} className="outline-none">
        {holdings.length === 0 ? <NoCopies /> : (
          <ul className="-my-4 divide-y">
            {holdings.map((holding) => (
              <HoldingRow key={holding.holdingId} holding={holding} name={printing.name} takenBy={takenBy} hasCollections={hasCollections} doors={doors} onRemove={() => setRemoving({ holdingId: holding.holdingId, open: true })} />
            ))}
          </ul>
        )}
        {value.priced > 0 && value.unpriced > 0 && <p className="mt-6 text-xs text-muted-foreground"><LeftOut total={value} /></p>}
        {past.length > 0 && <PastPhotos past={past} name={printing.name} doors={doors} />}
      </div>
      {removing && <RemoveWindow copy={{ holdingId: removing.holdingId, printing }} open={removing.open} onOpenChange={(open) => setRemoving({ ...removing, open })} onRemove={doors.onRemove} />}
    </Panel>
  );
}

function NoCopies() {
  const t = useT("cardPage.copies");
  const { printingId } = useScreen();
  return (
    <Empty className="p-2">
      <EmptyHeader>
        <EmptyTitle>{t("none")}</EmptyTitle>
        <EmptyDescription>{t("noneText")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><AppLink href={`/cards/add?card=${printingId}`} className={buttonVariants()}><PlusIcon />{t("add")}</AppLink></EmptyContent>
    </Empty>
  );
}

function AddAnother() {
  const t = useT("cardPage.copies");
  const { printingId } = useScreen();
  return <AppLink href={`/cards/add?card=${printingId}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}><PlusIcon />{t("another")}</AppLink>;
}

/** As if there was one kind of copy, the most common case. */
export function CopiesBones() {
  const t = useT("cardPage");
  return (
    <Panel title={t("copies.title")} description={<WordsBone text={t("copies.summary", { copies: 2, free: "1" })} />} action={<AddAnother />}>
      <div aria-hidden className={cn(HOLDING, "-my-4")}>
        <div>
          <p className="text-sm"><WordBone chars={14} /></p>
          <p className="text-sm"><WordBone chars={9} /></p>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <dl className={AMOUNTS}>
            <Cell label={t("copies.quantity")}><Bone className="h-6 w-20" /></Cell>
            <Cell label={t("copies.free")}><WordBone chars={2} /></Cell>
            <Cell label={t("copies.value")}><WordBone chars={7} /></Cell>
            <Cell label={t("copies.paid")}><WordBone chars={9} /></Cell>
          </dl>
          <div className={WHERE}>
            <Labelled label={t("where.free")}><Bone className="h-7 w-32 rounded-lg" /></Labelled>
            <Labelled label={t("where.title")}><Bone className="h-7 w-44 rounded-lg" /></Labelled>
            <Labelled label={t("photos.title")}><Bone className="h-7 w-32 rounded-lg" /></Labelled>
          </div>
        </div>
      </div>
    </Panel>
  );
}
