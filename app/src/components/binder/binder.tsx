"use client";
import { useCallback, useDeferredValue, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref, type SyntheticEvent } from "react";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { useMedia } from "@/lib/use-media.ts";
import { BinderPage, GAP } from "./binder-page.tsx";
import { COVER, OnWidth, Pager } from "./cover.tsx";
import { Flying } from "./flying.tsx";
import type { PocketActions } from "./pocket.tsx";
import { pocketAt, POCKETS, type CardPocket, type MissingPocket, type Pockets } from "./pockets.ts";
import { Rings } from "./rings.tsx";
import { TurningPages, type PageTurner } from "./turning-pages.tsx";
import { usePocketDrag } from "./use-pocket-drag.ts";
import { usePocketKeys } from "./use-pocket-keys.ts";
import { useSettling } from "./use-settling.ts";

/** What the screen around a binder can ask of it. */
export type BinderHandle = {
  /** Turns to the page of a pocket, counted from 0. */
  open: (index: number) => void;
};

type Props = PocketActions & {
  ref?: Ref<BinderHandle>;
  /** Colour of the cover. Without it the cover has the accent colour. */
  hue?: number;
  /** Pages of the whole binder, also the ones that nobody has read yet. */
  pages: number;
  /** See `pocketsOf`. */
  pockets: Pockets;
  /** The open page, from 1. On a wide screen the one beside it is open too. */
  page: number;
  onPage: (page: number) => void;
  /** Cards can be moved to another pocket: with the mouse, with a finger that holds one for a moment, or with the keyboard. */
  onMove?: (from: number, to: number) => void;
  /** The pocket of the card that has just been taken in hand, and null when the hand is empty again. */
  onHold?: (index: number | null) => void;
  /** Written under the pages when no card is in hand. `turns` says if there are other pages. Without a note the binder says how to turn them. */
  note?: (turns: boolean) => ReactNode;
};

/**
 * An open binder: pages of nine pockets, two of them from 1024px of width. The list of the cards and the collections use it, so the two never differ. The
 * screen gives the pockets that it knows and asks for the others when `onPage` says that another page is open. `onAdd` is for the first empty pocket,
 * `onFill` for the place of a missing card with a free copy, `onTakeOut` for the button on a card. The last two need a block around (`Later` or `Around`).
 */
export function Binder({ ref, hue, pages: known, pockets, page, onPage, onAdd, onMove, onHold, onFill, onTakeOut, note }: Props) {
  const t = useT("binder");
  const { integer } = useFormat();
  const spread = useMedia("(min-width: 1024px)", true);
  const step = spread ? 2 : 1;
  const used = Math.max(known, Math.ceil(pockets.length / POCKETS));
  // The page beside the last one takes a card too.
  const pages = onMove ? Math.ceil(used / step) * step : used;
  const current = Math.min(page, pages) - 1;
  const first = spread ? current - (current % 2) : current;

  const turner = useRef<PageTurner>(null);
  const pageOf = (index: number) => Math.floor(index / POCKETS / step) * step;
  const open = (index: number) => turner.current?.go(pageOf(index));
  useImperativeHandle(ref, () => ({ open }));
  const turn = (side: -1 | 1, again = false) => turner.current?.turn(side, again);
  const show = useCallback((at: number) => onPage(at + 1), [onPage]);

  const { drag, area, ghost, handRef, start, wasDragged } = usePocketDrag({
    turner,
    // On a page that nobody has read yet no card is put down.
    onDrop: (from, to) => (to === null || pocketAt(pockets, to) === undefined ? open(from) : onMove?.(from, to)),
  });
  const air = useRef<HTMLDivElement>(null);
  useSettling({ area, air, turner, handRef, pockets, openPages: `${first}+${step}`, holding: drag !== null });

  /** The card of an event, when it can be moved. A button on the card has its own job. */
  const cardAt = ({ target }: SyntheticEvent) => {
    if (!onMove || !(target instanceof Element) || target.closest("button")) return null;
    const pocket = target.closest<HTMLElement>("[data-pocket]");
    const index = Number(pocket?.dataset.pocket);
    return pocket && pockets[index]?.kind === "card" ? { pocket, index } : null;
  };
  const { held, onKeyDown, letGo } = usePocketKeys({ area, pockets, pages, step, first, pageOf, cardAt, turn, open, onMove });
  const from = drag?.from ?? held?.from;
  const to = drag ? (drag.over ?? undefined) : held?.to;

  const tellHold = useEffectEvent((index: number | null) => onHold?.(index));
  useEffect(() => {
    if (from === undefined) return;
    tellHold(from);
    return () => tellHold(null);
  }, [from]);

  // Always the same functions: a page that turns is not drawn again.
  const now = useRef({ onAdd, onFill, onTakeOut });
  useLayoutEffect(() => { now.current = { onAdd, onFill, onTakeOut }; });
  const [press] = useState(() => ({
    add: () => now.current.onAdd?.(),
    fill: async (pocket: MissingPocket) => now.current.onFill?.(pocket),
    takeOut: async (pocket: CardPocket, button: HTMLElement) => now.current.onTakeOut?.(pocket, button),
  }));
  const [moves, adds, fills, takesOut] = [onMove, onAdd, onFill, onTakeOut].map((action) => action !== undefined);
  // The first pocket after the last card. While the last pages are not read nobody knows where it is.
  const free = pockets.length > 0 && pockets.at(-1) === undefined ? -1 : pockets.length;
  // The pages around are drawn after the open ones, so their pictures come later in the line.
  const later = useDeferredValue(pockets);
  const drawPage = useCallback(
    (at: number) => {
      const start = at * POCKETS;
      const known = at >= first && at < first + step ? pockets : later;
      const here = (index: number | undefined) => (index !== undefined && index >= start && index < start + POCKETS ? index : undefined);
      return (
        <BinderPage
          start={start}
          pockets={Array.from({ length: POCKETS }, (_, i) => (at < 0 ? null : pocketAt(known, start + i)))}
          free={here(free) ?? -1}
          from={here(from)}
          to={here(to)}
          moves={moves!}
          holes={!spread ? null : at % 2 === 1 ? "left" : "right"}
          onAdd={adds ? press.add : undefined}
          onFill={fills ? press.fill : undefined}
          onTakeOut={takesOut ? press.takeOut : undefined}
        />
      );
    },
    [adds, fills, first, free, from, later, moves, pockets, press, spread, step, takesOut, to],
  );

  const nameAt = (index: number) => {
    const pocket = pocketAt(pockets, index);
    return pocket?.kind === "card" || pocket?.kind === "missing" ? pocket.printing.name.text : "";
  };
  const placeOf = (index: number) => {
    const pocket = pocketAt(pockets, index);
    const kind = pocket === undefined ? "unread" : pocket?.kind === "card" || pocket?.kind === "missing" ? pocket.kind : "empty";
    return t(`at.${kind}`, { page: integer(Math.floor(index / POCKETS) + 1), pocket: integer((index % POCKETS) + 1), name: nameAt(index) });
  };
  const turns = pages > step;
  const said = note?.(turns) || (turns && <span className="pointer-coarse:hidden">{t("keys")}</span>);
  const flying = drag && pockets[drag.from];
  const one = t("page", { page: integer(current + 1), pages: integer(pages) });
  return (
    <div className="group/binder relative" data-holding={from === undefined ? undefined : ""}>
      <div
        ref={area}
        role="region"
        aria-label={t("region")}
        data-binder
        tabIndex={-1}
        style={{ "--h": hue ?? "var(--ah)" } as CSSProperties}
        onKeyDown={drag ? undefined : onKeyDown}
        onPointerDown={(event) => {
          letGo();
          const card = cardAt(event);
          if (card) start(event, card.pocket, card.index);
        }}
        // The browser would drag the picture or the link by itself.
        onDragStart={(event) => cardAt(event) && event.preventDefault()}
        // A click with detail 0 comes from the keyboard, never from the end of a drag. The second click of two does nothing on a pocket: the first may have just changed what is there.
        onClickCapture={(event) => {
          if (event.detail > 1 && (event.target as Element).closest("[data-pocket]")) {
            event.preventDefault();
            event.stopPropagation();
          } else if (event.detail !== 0 && cardAt(event) && wasDragged()) event.preventDefault();
        }}
        onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && letGo()}
        className={`${COVER} border-[oklch(0.72_0.05_var(--h))] bg-[oklch(0.835_0.052_var(--h))] text-[oklch(0.25_0.035_var(--h))] [--page-light:oklch(0.9_0.12_var(--h))] dark:border-[oklch(0.45_0.045_var(--h))] dark:bg-[oklch(0.3_0.045_var(--h))] dark:text-[oklch(0.955_0.015_var(--h))]`}
      >
        <Pager turn={(side) => ((side < 0 ? first > 0 : first + step < pages) ? () => turn(side) : null)}>
          <OnWidth narrow={one} wide={first + 1 < pages ? t("pages", { left: integer(first + 1), right: integer(first + 2), pages: integer(pages) }) : one} />
        </Pager>
        <TurningPages
          turner={turner}
          first={first}
          page={current}
          spread={spread}
          pages={pages}
          onTurn={show}
          keep={drag ? Math.floor(drag.from / POCKETS) : undefined}
          gap={GAP}
          rings={spread && <Rings />}
        >
          {drawPage}
        </TurningPages>
      </div>
      {(held || said) && (
        <div aria-live="polite" className="mt-2 flex min-h-7 flex-wrap items-center justify-center gap-x-2 text-center text-xs text-muted-foreground">
          {held ? (held.to === held.from ? t("inHand", { name: nameAt(held.from) }) : placeOf(held.to)) : said}
        </div>
      )}
      {/* Contained, so a card that was let go outside does not make the document longer. */}
      <div ref={air} inert aria-hidden className="pointer-events-none absolute inset-0 z-20 contain-layout" />
      {drag && flying?.kind === "card" && <Flying ref={ghost} drag={drag} card={flying} />}
    </div>
  );
}
