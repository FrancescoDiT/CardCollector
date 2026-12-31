"use client";
import { XIcon } from "lucide-react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from "react";
import { flushSync } from "react-dom";
import { POCKETS } from "@/components/binder/pockets.ts";
import { CardArt } from "@/components/cards/card-art.tsx";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { calm } from "@/lib/calm.ts";
import { moved, type Card } from "./card-list.ts";
import { useGlide } from "./use-glide.ts";
import { useReorder } from "./use-reorder.ts";

const COLUMNS = 3;
const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS, PageDown: POCKETS, PageUp: -POCKETS };

const cellOf = (list: HTMLElement | null, id: string) => list?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
const bringInView = (cell: Element | null | undefined) => cell?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });

function focusOn(list: HTMLElement | null, id: string) {
  const cell = cellOf(list, id);
  cell?.querySelector("button")?.focus({ preventScroll: true });
  bringInView(cell);
}

/** The card that an event comes from. */
const cardAt = (event: SyntheticEvent) => (event.target as Element).closest<HTMLElement>("[data-card]");

/** The place reached with a key, or null when the key does nothing here. */
function reach(at: number, key: string, last: number): number | null {
  if (key === "Home") return 0;
  if (key === "End") return last;
  const step = STEPS[key];
  if (!step) return null;
  const to = at + step;
  if (to >= 0 && to <= last) return to;
  const row = (index: number) => Math.floor(index / COLUMNS);
  // Below the last full row there can still be some cards, and above the first page some rows.
  if (step > 1) return row(at) < row(last) ? last : at;
  return step < -1 ? at % COLUMNS : at;
}

/** The chosen cards in pages of nine, as the binder of a collection shows them. They change place by mouse, finger and keyboard. */
export function ChosenCards({ cards, visible, onChange, say, onEmpty }: {
  cards: readonly Card[];
  /** On a phone the cards are in a tab. */
  visible: boolean;
  onChange: (next: (cards: readonly Card[]) => readonly Card[]) => void;
  /** Tells what happened to who does not see it. */
  say: (text: string) => void;
  /** The last card went away together with the focus. */
  onEmpty: () => void;
}) {
  const t = useT("customSets");
  const { integer } = useFormat();
  const list = useRef<HTMLUListElement>(null);
  const air = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState("");
  const ids = useMemo(() => cards.map(({ printingId }): string => printingId), [cards]);
  const byId = useMemo(() => new Map<string, Card>(cards.map((card) => [card.printingId, card])), [cards]);
  const nameOf = (id: string) => byId.get(id)?.name.text ?? "";
  const place = (at: number) => ({ n: integer(at + 1), total: integer(ids.length) });
  const { held, order, start, toggle, moveTo, putDown } = useReorder({
    ids,
    list,
    onMove: (id, from, to) => {
      onChange((all) => moved(all, from, to));
      say(t("said.put", { name: nameOf(id), ...place(to) }));
    },
    onBack: (id, at) => say(t("said.back", { name: nameOf(id), n: integer(at + 1) })),
  });

  // The page can take the card in hand away for a moment to give it another place, and the focus with it. Before the glide, which draws the card where it was.
  useLayoutEffect(() => { if (held?.keys) focusOn(list.current, held.id); }, [held]);
  useGlide({ list, air, order, visible });

  // A new card goes last, and one that comes back goes where it was: neither may be in view.
  const before = useRef(ids);
  useEffect(() => {
    const was = new Set(before.current);
    const came = ids.findLast((id) => !was.has(id));
    before.current = ids;
    if (came && visible) bringInView(cellOf(list.current, came));
  }, [ids, visible]);

  const remove = (id: string) => {
    putDown(true);
    const at = order.indexOf(id);
    const next = order[at + 1] ?? order[at - 1];
    flushSync(() => {
      onChange((all) => all.filter(({ printingId }) => printingId !== id));
      if (next) setActive(next);
    });
    say(t("said.removed", { name: nameOf(id) }));
    if (next) cellOf(list.current, next)?.querySelector("button")?.focus({ preventScroll: true });
    else onEmpty();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const id = cardAt(event)?.dataset.card;
    if (!id || event.altKey || event.ctrlKey || event.metaKey) return;
    // Held down, these would go on by themselves.
    if (event.repeat && ["Enter", " ", "Delete", "Backspace"].includes(event.key)) return event.preventDefault();
    if ((event.key === "Delete" || event.key === "Backspace") && !held) {
      event.preventDefault();
      return remove(id);
    }
    const at = order.indexOf(id);
    const to = reach(at, event.key, order.length - 1);
    if (to === null) return;
    event.preventDefault();
    if (to === at) return;
    if (held) {
      moveTo(to);
      say(t("said.at", place(to)));
    } else {
      setActive(order[to]!);
      focusOn(list.current, order[to]!);
    }
  };

  const onClick = (event: MouseEvent) => {
    const id = cardAt(event)?.dataset.card;
    if (!id) return;
    if ((event.target as Element).closest("[data-remove]")) return remove(id);
    // A click of the pointer only chooses the card. Space and Enter have no detail.
    if (event.detail > 0) return;
    if (!held) say(t("said.taken", { name: nameOf(id), ...place(order.indexOf(id)) }));
    toggle(id);
  };

  const onBlur = ({ currentTarget, relatedTarget }: FocusEvent) => { if (held?.keys && !currentTarget.contains(relatedTarget)) putDown(true); };
  const stop = order.includes(active) ? active : order[0];

  return (
    <div className="relative">
      <ul
        ref={list}
        aria-label={t("chosen.title")}
        aria-describedby="custom-set-keys"
        onPointerDown={(event) => {
          const cell = cardAt(event);
          if (cell && !(event.target as Element).closest("[data-remove]")) start(event, cell);
        }}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onFocus={(event) => { const id = cardAt(event)?.dataset.card; if (id) setActive(id); }}
        onBlur={onBlur}
        className="relative grid grid-cols-3 gap-2 select-none"
      >
        {/* All in one list with their own keys, so a card that changes page is still the same one. */}
        {order.flatMap((id, i) => [
          i % POCKETS === 0 && order.length > POCKETS && (
            <li key={`page-${i}`} aria-hidden className="col-span-3 flex items-center gap-2 text-[11px] font-medium text-muted-foreground not-first:mt-2 after:h-px after:flex-1 after:bg-border">
              {t("chosen.page", { n: integer(i / POCKETS + 1) })}
            </li>
          ),
          <ChosenCard key={id} card={byId.get(id)!} at={i} total={order.length} held={held?.id === id} stop={id === stop} />,
        ])}
      </ul>
      <div ref={air} aria-hidden className="pointer-events-none absolute inset-0" />
      <p id="custom-set-keys" className="sr-only">{t("chosen.keys")}</p>
    </div>
  );
}

/** The list hears what is pressed, so a long one draws again only the cards that change. */
const ChosenCard = memo(function ChosenCard({ card, at, total, held, stop }: {
  card: Card;
  at: number;
  total: number;
  held: boolean;
  /** The one that Tab reaches. */
  stop: boolean;
}) {
  const t = useT("customSets.chosen");
  const { integer } = useFormat();
  const name = card.name.text;
  const n = integer(at + 1);
  return (
    <li data-card={card.printingId} data-held={held || undefined} className="group/card relative min-w-0">
      <button
        type="button"
        aria-pressed={held}
        title={name}
        tabIndex={stop ? 0 : -1}
        className="block w-full cursor-grab rounded-md outline-none [-webkit-touch-callout:none] focus-visible:ring-3 focus-visible:ring-ring aria-pressed:ring-3 aria-pressed:ring-primary"
      >
        <span className="sr-only">{t("card", { name, code: card.code, n, total: integer(total) })}</span>
        {/* While the card is in hand its place stays visible. */}
        <span data-picture aria-hidden className="block group-data-held/card:opacity-35 group-data-landing/card:opacity-35"><CardArt card={card} /></span>
      </button>
      <span aria-hidden className="pointer-events-none absolute bottom-1 left-1 rounded-full bg-card/90 px-1.5 text-[11px] leading-5 font-semibold tabular-nums">{n}</span>
      <button
        type="button"
        data-remove
        tabIndex={-1}
        aria-label={t("takeOut", { name })}
        title={t("takeOut", { name })}
        className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full border bg-card/95 text-foreground opacity-0 shadow-sm transition-opacity outline-none after:absolute after:-inset-1.5 group-focus-within/card:opacity-100 group-hover/card:opacity-100 hover:bg-muted pointer-coarse:opacity-100"
      >
        <XIcon className="size-3.5" />
      </button>
    </li>
  );
});
