"use client";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EstimateTag, LeftOut, PricesNote, TotalAmount } from "@/components/app/amount.tsx";
import { Bone, WordBone, WordsBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import type { Filters } from "@/contracts/cards.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { FilterBar } from "./filter-bar.tsx";
import { ListControls } from "./list-controls.tsx";
import { SavedFilters } from "./saved-filters.tsx";
import { Around, useScreen, type Doors, type Question, type Saved, type Totals } from "./screen.ts";
import { useCardList } from "./use-card-list.ts";
import { useSelection } from "./use-selection.ts";

/** The page of the owned cards. `children` is the block `FirstCards`, with the cards. */
export function CardsScreen({ children, ...doors }: Doors & { children: ReactNode }) {
  const { forget, ...cards } = useCardList();
  const { settings: { cardView } } = useFrame();
  const t = useT("cards.gone");
  const [totals, setTotals] = useState<Totals | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const selection = useSelection();
  const selectButton = useRef<HTMLButtonElement>(null);
  const tell = useCallback((answer: Totals, { filters }: Question) => {
    setTotals(answer);
    forget(filters, answer.filters);
    sayGone(answer.gone, t);
  }, [forget, t]);
  const tellSaved = useCallback((next: Saved) => setSaved(next), []);
  // Without cards there is nothing to filter.
  const nothing = totals?.empty?.why === "noCards" || totals?.empty?.why === "noCardsInGame";
  return (
    <Around value={{ ...cards, doors, view: cards.list.view ?? cardView, totals, tell, tellSaved, selection, selectButton }}>
      <Page>
        <Header />
        {!nothing && (
          <>
            <FilterBar><SavedFilters drawn={saved} /></FilterBar>
            <ListControls />
          </>
        )}
        {children}
        <PricesNote />
      </Page>
    </Around>
  );
}

/** Says that something in the filters does not exist any more. The answers that come together say it once. */
export function sayGone(gone: Totals["gone"], t: (kind: "collections" | "places", values: { n: number }) => string) {
  for (const kind of ["collections", "places"] as const) if (gone[kind] > 0) toast(t(kind, { n: gone[kind] }), { id: `gone-${kind}` });
}

/** Which filters make the list count only some of the copies. */
const insideOf = ({ collections, places }: Filters) => (places.length === 0 ? "collections" : collections.length === 0 ? "places" : "both");

function Header() {
  const t = useT("cards");
  const words = useT("common");
  const { integer } = useFormat();
  const { list: { game }, totals } = useScreen();
  const counted = (copies: number, cards: number) => t("summary", { copies: words("copies", { n: copies }), cards: words("differentCards", { n: cards }) });
  const summary = totals?.summary;
  return (
    <PageHeader
      title={game ? <span className="flex items-center gap-3"><GameMark game={game} className="size-6" />{t("titleOf", { game: words(`game.${game}`) })}</span> : t("title")}
      description={
        <span role="status">
          {summary ? counted(summary.copies, summary.cards) : <WordsBone text={counted(1000, 100)} />}
          {summary && summary.copies < summary.owned && <span className="block text-xs">{t(`inside.${insideOf(totals.filters)}`, { n: integer(summary.owned) })}</span>}
        </span>
      }
    >
      {(!summary || summary.copies > 0) && (
        <div className="sm:text-right">
          <p className="text-xs text-muted-foreground">{t("value")}</p>
          <p className="flex flex-row-reverse items-center justify-end gap-2 text-2xl font-semibold tracking-tight sm:flex-row">
            {summary ? <>{summary.value.priced > 0 && <EstimateTag className="font-normal tracking-normal" />}<TotalAmount total={summary.value} counted /></> : <><Bone className="h-5 w-13 rounded-full" /><WordBone chars={8} /></>}
          </p>
          {/* The line keeps its place while it is empty, so that the list below does not move when the numbers arrive. */}
          <p className="min-h-4 text-xs text-muted-foreground">{summary && summary.value.priced > 0 && <LeftOut total={summary.value} />}</p>
        </div>
      )}
    </PageHeader>
  );
}
