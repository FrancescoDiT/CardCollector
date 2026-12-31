"use client";

import { memo, useDeferredValue, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/utils.ts";
import type { Side } from "./curl.ts";
import { PageCurl, type Air } from "./page-curl.ts";

/** What the buttons, the keyboard and a held card can ask to the pages. */
export type PageTurner = {
  /** Turns to the next (1) or previous (-1) pages, when there are any. `again` is for a key that stays down. */
  turn: (side: Side, again?: boolean) => void;
  /** Goes to the pages that start with `first`, turning the ones in between. */
  go: (first: number) => void;
  /** Follows a held card. Gives back the edge it is on, 0 for none. Staying there turns the page. */
  carry: (x: number, y: number) => Side | 0;
  /** The card was put down. */
  letGo: () => void;
  /** A page is on its way. */
  isTurning: () => boolean;
};

/** Pages in the air are never this far from the ones that are open. */
const FAR = 24;

/**
 * The open pages of a binder. Near the outer edge the page lifts under the pointer and shows the one below. A click there, or a card held there, turns it. The
 * pages before and after wait below, hidden, with their pictures loaded.
 *
 * The element around it sets two variables: `--page-light`, the colour of the light under a lifted page, and `--page-margin`, how far outside the pages the
 * edge still answers.
 */
export function TurningPages({
  first,
  page,
  spread,
  pages,
  onTurn,
  turner,
  keep,
  rings,
  gap,
  children,
}: {
  /** The page on the left, or the only one. Here pages are counted from 0. */
  first: number;
  /** The one of the two that a narrow screen shows. The server does not know the width and draws both, so the style sheet hides the other. */
  page: number;
  /** Whether two facing pages are on screen. */
  spread: boolean;
  pages: number;
  /** Shows other pages. The movement is only a picture above them. */
  onTurn: (first: number) => void;
  turner?: Ref<PageTurner>;
  /** A page that stays in the document while it is turned away: a finger holds a card taken from it. */
  keep?: number;
  /** Drawn above the pages, on the spine, when two of them are open. See `Rings`. */
  rings?: ReactNode;
  /** Space between two facing pages, in pixels. */
  gap: number;
  /**
   * Draws one page. Page -1 is the back of a single page: nothing is known about it. As long as it is the same function, the pages that are there are not drawn
   * again.
   */
  children: (page: number) => ReactNode;
}) {
  const [curl] = useState(() => new PageCurl());
  const root = useRef<HTMLDivElement>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  // The pages around come in a later render, so the first picture and each turn start at once.
  const near = useDeferredValue<number | null>(first, null);
  const [{ still, reach }, setAir] = useState<Air>({ still: first, reach: first });

  const span = spread ? 2 : 1;
  const previous = first > 0;
  const next = first + span < pages;
  // Pages seen below the ones in the air, or on them. None when the app has just opened a page far away.
  const seen = [first, still, reach].filter((at) => Math.abs(at - first) <= FAR);
  const [low, high] = [Math.min(...seen), Math.max(...seen)];
  const around = near === null ? [] : Array.from({ length: 3 * span }, (_, i) => near - span + i);
  const end = Math.max(high + span, Math.ceil(pages / span) * span);
  const mounted = [...new Set([...Array.from({ length: high - low + span }, (_, i) => low + i), ...around, ...(keep === undefined ? [] : [keep])])]
    .filter((at) => at >= 0 && at < end)
    .sort((a, b) => a - b);

  useEffect(() => curl.attach(root.current!, sheets.current!, stage.current!), [curl]);
  // Also when the pages around have arrived.
  useLayoutEffect(() => curl.sync({ first, span, pages }, onTurn, setAir), [curl, first, span, pages, onTurn, still, reach, near]);
  useImperativeHandle(
    turner,
    () => ({
      turn: (side, again) => curl.turn(side, again),
      go: (page) => curl.go(page),
      carry: (x, y) => curl.point(x, y, true),
      letGo: () => curl.leave(),
      isTurning: () => curl.isTurning(),
    }),
    [curl],
  );

  return (
    <div
      ref={root}
      // Contained, so a page in the air does not make the document longer.
      className="group/pages relative isolate contain-layout"
      onPointerMove={(event) => event.pointerType !== "touch" && curl.point(event.clientX, event.clientY, false)}
      onPointerLeave={() => curl.leaveHover()}
    >
      <div ref={sheets} style={{ gap }} className="grid lg:grid-cols-2">
        {mounted.map((at) => (
          <Sheet key={at} at={at} shown={at >= first && at < first + span} wideOnly={spread && at !== page}>{children}</Sheet>
        ))}
        {near !== null && !spread && <Sheet at={-1} shown={false}>{children}</Sheet>}
      </div>
      {rings}
      <div ref={stage} inert aria-hidden className="pointer-events-none absolute inset-0" />
      {/* While the last page turns its edge stays, or a second click would open what is below. */}
      {(previous || still > first) && <Edge side={-1} onClick={() => curl.turn(-1)} />}
      {(next || still < first) && <Edge side={1} onClick={() => curl.turn(1)} />}
    </div>
  );
}

function Sheet({ at, shown, wideOnly = false, children }: { at: number; shown: boolean; wideOnly?: boolean; children: (page: number) => ReactNode }) {
  return (
    <div
      data-page={at < 0 ? "back" : at}
      inert={!shown}
      className={cn("relative col-start-1 row-start-1 grid min-w-0", at % 2 === 1 && "lg:col-start-2", wideOnly && "max-lg:hidden", !shown && "invisible")}
    >
      <OnPage at={at}>{children}</OnPage>
    </div>
  );
}

/** What is on a page. Drawn once: when a page turns, the ones already there only show or hide. */
const OnPage = memo(function OnPage({ at, children }: { at: number; children: (page: number) => ReactNode }) {
  return children(at);
});

/** The outer edge of a page. It is not visible: the page that lifts says that it can be turned. The arrows do the same for the keyboard. */
function Edge({ side, onClick }: { side: Side; onClick: () => void }) {
  return (
    <span
      aria-hidden
      data-edge={side}
      onClick={onClick}
      className={cn(
        "absolute inset-y-0 z-10 w-[calc(var(--page-margin)*2)] cursor-pointer select-none sm:w-[calc(var(--page-margin)+1.5rem)] group-data-lifted/pages:w-[calc(var(--page-margin)+3.375rem)]",
        side < 0 ? "left-[calc(var(--page-margin)*-1)]" : "right-[calc(var(--page-margin)*-1)]",
      )}
    />
  );
}
