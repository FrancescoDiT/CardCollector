"use client";
import { Suspense, use, useCallback, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EstimateTag, LeftOut, PricesNote, TotalAmount } from "@/components/app/amount.tsx";
import { Bone, WordBone, WordsBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Fails } from "@/components/app/later.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Page, PageHeader } from "@/components/app/panel.tsx";
import type { Filters } from "@/contracts/cards.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { FilterBar } from "./filter-bar.tsx";
import { ListControls } from "./list-controls.tsx";
import { SavedBlock } from "./saved-filters.tsx";
import { Around, useScreen, type Doors, type Question, type Totals } from "./screen.ts";
import { useCardList } from "./use-card-list.ts";
import { useSelection } from "./use-selection.ts";

/** The page of the owned cards. `children` is the block `FirstCards`, with the cards, `first` what is around them in the same answer, and `saved` the saved filters, whose names are known before. */
export function CardsScreen({ first, saved, savedNames, children, ...doors }: Doors & { first: Promise<Totals>; saved: Promise<ReactNode>; savedNames: readonly string[]; children: ReactNode }) {
  const { forget, ...cards } = useCardList();
  const { settings: { cardView } } = useFrame();
  const t = useT("cards.gone");
  const [totals, setTotals] = useState<Totals | null>(null);
  const selection = useSelection();
  const selectButton = useRef<HTMLButtonElement>(null);
  const tell = useCallback((answer: Totals, { filters }: Question) => {
    setTotals(answer);
    forget(filters, answer.filters);
    sayGone(answer.gone, t);
  }, [forget, t]);
  return (
    <Around value={{ ...cards, doors, view: cards.list.view ?? cardView, totals, tell, selection, selectButton }}>
      <Page>
        <Header first={first} />
        {/* Without cards there is nothing to filter: what says it has `data-nothing`. */}
        <div className="contents [main:has([data-nothing])_&]:hidden">
          <FilterBar><SavedBlock names={savedNames} block={saved} /></FilterBar>
          <ListControls />
        </div>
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

/**
 * What is around the cards comes from the newest answer. The first one is drawn by the server too, together with its cards: a slow phone needs a moment to
 * start React, and the title would change when somebody is already reading.
 */
function Told({ first, fallback, children }: { first: Promise<Totals>; fallback: ReactNode; children: (totals: Totals) => ReactNode }) {
  return <Fails of={useScreen().totals ?? first} failed={() => fallback}><Suspense fallback={fallback}><Read first={first}>{children}</Read></Suspense></Fails>;
}
const Read = ({ first, children }: { first: Promise<Totals>; children: (totals: Totals) => ReactNode }) => children(useScreen().totals ?? use(first));

function Header({ first }: { first: Promise<Totals> }) {
  const t = useT("cards");
  const words = useT("common");
  const { integer } = useFormat();
  const { list: { game } } = useScreen();
  const counted = (copies: number, cards: number) => t("summary", { copies: words("copies", { n: copies }), cards: words("differentCards", { n: cards }) });
  return (
    <PageHeader
      title={game ? <span className="flex items-center gap-3"><GameMark game={game} className="size-6" />{t("titleOf", { game: words(`game.${game}`) })}</span> : t("title")}
      description={
        <span role="status">
          <Told first={first} fallback={<WordsBone text={counted(1000, 100)} />}>
            {({ summary, filters }) => (
              <>
                {counted(summary.copies, summary.cards)}
                {summary.copies < summary.owned && <span className="block text-xs">{t(`inside.${insideOf(filters)}`, { n: integer(summary.owned) })}</span>}
              </>
            )}
          </Told>
        </span>
      }
    >
      <Told first={first} fallback={<Value />}>{({ summary }) => summary.copies > 0 && <Value of={summary.value} />}</Told>
    </PageHeader>
  );
}

/** The value of the cards of the list, or its placeholder. */
function Value({ of }: { of?: Totals["summary"]["value"] }) {
  const t = useT("cards");
  return (
    // On a phone it has a line of its own, or a short amount would go beside the title and the page would rise when it arrives.
    <div className="max-sm:w-screen sm:text-right">
      <p className="text-xs text-muted-foreground">{t("value")}</p>
      <p className="flex min-h-8 flex-row-reverse items-center justify-end gap-2 text-2xl font-semibold tracking-tight sm:flex-row">
        {of ? <>{of.priced > 0 && <EstimateTag className="font-normal tracking-normal" />}<TotalAmount total={of} counted /></> : <><Bone className="h-5 w-13 rounded-full" /><WordBone chars={8} /></>}
      </p>
      {/* The line keeps its place while it is empty, so that the list below does not move when the numbers arrive. */}
      <p className="min-h-4 text-xs text-muted-foreground">{of && of.priced > 0 && <LeftOut total={of} />}</p>
    </div>
  );
}
