import type { Ref } from "react";
import { createPortal } from "react-dom";
import { CardArt } from "@/components/cards/card-art.tsx";
import type { CardPocket } from "./pockets.ts";
import type { Drag } from "./use-pocket-drag.ts";

/** The card that follows the pointer. */
export const Flying = ({ drag, card, ref }: { drag: Drag; card: CardPocket; ref: Ref<HTMLDivElement> }) =>
  createPortal(
    <div ref={ref} aria-hidden className="pointer-events-none fixed top-0 left-0 z-50" style={{ translate: `${drag.x}px ${drag.y}px`, width: drag.width }}>
      <CardArt card={card.printing} className="-translate-x-1/2 -translate-y-1/2 rotate-3 shadow-2xl" />
    </div>,
    document.body,
  );
