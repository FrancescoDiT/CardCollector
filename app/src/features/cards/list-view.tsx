"use client";
import { useEffect, useRef, useState, type ComponentType, type ElementType, type ReactNode } from "react";
import { Failed } from "@/components/app/later.tsx";
import { Button } from "@/components/ui/button";
import { list } from "@/contracts/cards.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";
import { useLive, type Drawn } from "@/lib/live.tsx";
import { useMedia } from "@/lib/use-media.ts";
import { cn } from "@/lib/utils.ts";
import { GRID } from "./grid.tsx";
import { NoCards } from "./no-cards.tsx";
import { useScreen, type CardsAnswer } from "./screen.ts";
import { SelectionBar } from "./selection-bar.tsx";
import { SHORT_LIST } from "./short-list.tsx";
import { TABLE } from "./table.tsx";
import { useNearRows } from "./use-near-rows.ts";

export type Item = CardsAnswer["items"][number];
export type ItemProps = { card: Item; selecting: boolean; selected: boolean; off: boolean; onToggle: (id: Item["holdingId"]) => void };
/** How the same pages of cards are drawn. A page has nothing around it that the others do not share, so there is never a hole between two of them. */
export type Layout = {
  Frame: ComponentType<{ children: ReactNode }>;
  Page: "div" | "tbody" | "ul";
  pageClass?: string;
  Item: ComponentType<ItemProps>;
  /** The place of a card that is not here yet, as high as the card. So a page opened again has the height that it had. */
  Bone: ComponentType<{ i: number }>;
  /** Something that is not a card, as wide as the page. */
  Whole: ComponentType<{ children: ReactNode }>;
};

/** The table has ten columns, so a phone gets a short list. The server does not know the width: it draws both, and the style sheet hides one. */
function useLayouts(view: "grid" | "table" | "binder"): { layout: Layout; className?: string }[] {
  const wide = useMedia("(min-width: 768px)", true);
  const narrow = useMedia("(max-width: 767.98px)", true);
  if (view !== "table") return [{ layout: GRID }];
  return [...(wide ? [{ layout: TABLE, className: "max-md:hidden" }] : []), ...(narrow ? [{ layout: SHORT_LIST, className: "md:hidden" }] : [])];
}

/** The grid and the table: the same cards in the same order. `drawn` is the first page, that the server has already read. */
export function ListView({ drawn }: { drawn?: Drawn<typeof list> }) {
  const { list: { page }, view, change, selection } = useScreen();
  const layouts = useLayouts(view);
  const [newest, setNewest] = useState<CardsAnswer | null>(drawn?.data ?? null);
  const [top, setTop] = useState<CardsAnswer | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const focus = () => area.current?.focus();
  const total = newest?.total ?? PAGE_SIZE;
  const open = Math.max(1, Math.min(page, newest?.pages ?? page));
  const left = total - open * PAGE_SIZE;
  const none = newest?.empty != null;
  return (
    <div ref={area} tabIndex={-1} className="flex flex-col gap-(--space-gap) outline-none">
      {none && <NoCards answer={newest} done={focus} />}
      {layouts.map(({ layout, className }, at) => (
        <div key={className ?? "grid"} className={cn(className, none && "hidden")}>
          <layout.Frame>
            {Array.from({ length: open }, (_, i) => (
              <OnePage
                key={i}
                layout={layout}
                page={i + 1}
                drawn={i === 0 ? drawn : undefined}
                before={i === 0 ? top : null}
                rows={Math.min(PAGE_SIZE, total - i * PAGE_SIZE)}
                alone={open === 1 && at === 0}
                onAnswer={(answer) => { setNewest(answer); if (i === 0) setTop(answer); }}
              />
            ))}
          </layout.Frame>
        </div>
      ))}
      {left > 0 && newest && <More key={open} n={Math.min(PAGE_SIZE, left)} onMore={() => change({ page: open + 1 })} />}
      {selection.on && newest && <SelectionBar total={newest.total} />}
    </div>
  );
}

const DIMMED = "*:transition-opacity *:duration-200 data-old:*:opacity-55";

/**
 * It asks only while it is less than a screen away. Then what it has shown stays until it comes near again. `before` is what the same page has shown in
 * another view. `rows` are the cards that it will have, and a page that is `alone` asks also when it has none on the screen.
 */
function OnePage({ layout: { Page: Rows, pageClass, Item, Bone, Whole }, page, drawn, before, rows, alone, onAnswer }: {
  layout: Layout;
  page: number;
  drawn?: Drawn<typeof list>;
  before: CardsAnswer | null;
  rows: number;
  alone: boolean;
  onAnswer: (answer: CardsAnswer) => void;
}) {
  const Page = Rows as ElementType;
  const { question, tell, selection } = useScreen();
  const [shown, setShown] = useState(before ?? drawn?.data ?? null);
  const place = useRef<Element>(null);
  const near = useNearRows(place, shown) || alone;
  const { data, old, error, again } = useLive(list, near ? { ...question, page } : null, drawn);
  if (data && data !== shown) setShown(data);
  const now = useRef({ question, onAnswer });
  useEffect(() => { now.current = { question, onAnswer }; });
  const answer = old || error ? null : data;
  useEffect(() => {
    if (!answer) return;
    now.current.onAnswer(answer);
    tell(answer, now.current.question);
  }, [answer, tell]);
  return (
    <Page ref={place} data-old={old || undefined} className={cn(DIMMED, pageClass)}>
      {error && <Whole><Failed code={error.code} again={again} /></Whole>}
      {shown?.items.map((card) => {
        const selected = selection.chosen.has(card.holdingId);
        return <Item key={card.holdingId} card={card} selecting={selection.on} selected={selected} off={selection.full && !selected} onToggle={selection.toggle} />;
      })}
      {!shown && !error && Array.from({ length: rows }, (_, i) => <Bone key={i} i={i} />)}
    </Page>
  );
}

/** Opens the next page when its button comes near, or with a press. Another one at every page. */
function More({ n, onMore }: { n: number; onMore: () => void }) {
  const t = useT("cards");
  const place = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  useEffect(() => { more.current = onMore; });
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => { if (entries.some(({ isIntersecting }) => isIntersecting)) more.current(); }, { rootMargin: "800px 0px" });
    watch.observe(place.current!);
    return () => watch.disconnect();
  }, []);
  return <div ref={place} className="flex justify-center py-2"><Button variant="outline" onClick={onMore}>{t("more", { n })}</Button></div>;
}

/** Before the first answer. */
export function ListBones({ view }: { view: "grid" | "table" }) {
  const bones = ({ Frame, Page, pageClass, Bone }: Layout) => <Frame><Page className={pageClass}>{Array.from({ length: PAGE_SIZE }, (_, i) => <Bone key={i} i={i} />)}</Page></Frame>;
  return view === "grid" ? bones(GRID) : <><div className="max-md:hidden">{bones(TABLE)}</div><div className="md:hidden">{bones(SHORT_LIST)}</div></>;
}
