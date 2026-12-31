"use client";
import { FileUpIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PricesNote } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import { buttonVariants } from "@/components/ui/button";
import type { add } from "@/contracts/copies.ts";
import { useT } from "@/i18n/use-t.ts";
import type { Action } from "@/lib/calls.ts";
import { cn } from "@/lib/utils.ts";
import { DayPanel } from "./day-panel.tsx";
import { JustAdded } from "./just-added.tsx";
import { keep, useKept } from "./kept.ts";
import { QuickEntry } from "./quick-entry.tsx";
import { SearchPanel, type Chosen } from "./search-panel.tsx";

/** The page that adds cards. `card` is the one that the address has already chosen, and `counts` the block `CountsFrom`. */
export function AddCardsScreen({ card, counts, onAdd }: { card: string | null; counts: ReactNode; onAdd: Action<typeof add> }) {
  const t = useT("copies");
  const words = useT("common.nav");
  const { day } = useKept();
  const [chosen, setChosen] = useState<Chosen | null>(() => (card === null ? null : { printingId: card, found: null }));
  return (
    <Page>
      <PageHeader title={t("title")} description={t("text")}>
        <AppLink href="/cards/import" className={cn(buttonVariants({ variant: "outline" }))}><FileUpIcon />{words("import")}</AppLink>
      </PageHeader>
      <div className="grid items-start gap-(--space-gap) lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-(--space-gap)">
          <DayPanel day={day} onChange={(next) => keep({ day: next })} counts={counts} />
          <SearchPanel chosen={chosen} onChoose={setChosen} onAdd={onAdd} />
          <QuickEntry onAdd={onAdd} />
        </div>
        <JustAdded estimate={chosen === null} className="lg:sticky lg:top-20" />
      </div>
      <PricesNote />
    </Page>
  );
}
