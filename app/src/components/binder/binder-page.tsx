"use client";
import { memo, useState } from "react";
import { cn } from "@/lib/utils.ts";
import { PocketView, type PocketActions } from "./pocket.tsx";
import { POCKETS, versionOf, type Pocket } from "./pockets.ts";
import { holesOn } from "./rings.tsx";

/** Between two facing pages, in pixels. The cover is seen there. */
export const GAP = 12;
export const SHEET = "grid grid-cols-3 content-start gap-2 rounded-lg bg-card p-2 text-foreground sm:gap-2.5 sm:p-4 lg:px-6";

type Props = PocketActions & {
  /** The place in the binder of its first pocket. Negative for the back of a single page, where nothing is known. */
  start: number;
  /** Its nine pockets. */
  pockets: readonly (Pocket | null | undefined)[];
  /** The pocket that has the button to add, when it is on this page. */
  free: number;
  /** The pocket a card in hand was taken from, and the one it would go to. */
  from: number | undefined;
  to: number | undefined;
  /** A card can be taken in hand. */
  moves: boolean;
  /** Where the holes for the rings are. Null when the page is alone on the screen. */
  holes: "left" | "right" | null;
};

const same = (one: Pocket | null | undefined, other: Pocket | null | undefined) => one === other || (!!one && !!other && JSON.stringify(one) === JSON.stringify(other));

/** Nine pockets. An answer has eight pages, and a page that is still in the air may not be there any more: it lands with the cards that it had. */
export function BinderPage({ pockets, ...props }: Props) {
  const [drawn, setDrawn] = useState(pockets);
  const now = pockets.includes(undefined) && !drawn.includes(undefined) ? drawn : pockets;
  if (now !== drawn) setDrawn(now);
  return <Drawn {...props} pockets={now} />;
}

/** Each answer brings new objects, often with what the page has already. Then it is not drawn again, because the answer can come while the page is in the air. */
const Drawn = memo(
  function Drawn({ start, pockets, free, from, to, moves, holes, onAdd, onFill, onTakeOut }: Props) {
    return (
      // A narrow screen has no rings, also in the first picture, which the server draws for a wide one.
      <ul className={cn(SHEET, "max-lg:bg-none!", moves && "select-none")} style={holes ? holesOn(holes, GAP / 2) : undefined}>
        {pockets.map((pocket, i) => {
          const index = start < 0 ? -1 : start + i;
          return (
            <li
              key={i}
              data-pocket={index}
              // Takes the focus after its button went away.
              tabIndex={-1}
              className={cn(
                // On a phone a message covers the end of the page.
                "min-w-0 scroll-mt-24 scroll-mb-44 rounded-md outline-none transition-shadow focus-visible:ring-3 focus-visible:ring-ring/60 md:scroll-mb-24",
                moves && pocket?.kind === "card" && "[-webkit-touch-callout:none]",
                to === index && from !== index && "ring-3 ring-primary",
                from === index && "opacity-35",
              )}
            >
              {/* Another card has its own elements, so the ones before it can fade. */}
              <PocketView key={versionOf(pocket)} pocket={pocket} onAdd={index >= 0 && index === free ? onAdd : undefined} onFill={onFill} onTakeOut={onTakeOut} />
            </li>
          );
        })}
      </ul>
    );
  },
  ({ pockets: before, ...was }, { pockets, ...is }) =>
    (Object.keys(is) as (keyof typeof is)[]).every((name) => was[name] === is[name]) && Array.from({ length: POCKETS }).every((_, i) => same(before[i], pockets[i])),
);
