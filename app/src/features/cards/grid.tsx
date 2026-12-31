"use client";
import { CheckIcon } from "lucide-react";
import { memo, type ReactNode } from "react";
import { CardGrid, CardTileBone } from "@/components/cards/card-grid.tsx";
import { CardTile } from "@/components/cards/card-tile.tsx";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import type { ItemProps, Layout } from "./list-view.tsx";

export const GRID: Layout = {
  Frame: ({ children }: { children: ReactNode }) => <CardGrid className="pt-2">{children}</CardGrid>,
  Page: "div",
  pageClass: "contents",
  Item: memo(Tile),
  Bone: CardTileBone,
  Whole: ({ children }) => <div className="col-span-full">{children}</div>,
};

/** While the cards are being chosen a box covers each one, and the link below is switched off. */
function Tile({ card, selecting, selected, off, onToggle }: ItemProps) {
  const t = useT("cards.select");
  const words = useT("common.language");
  if (!selecting) return <div className="min-w-0"><CardTile card={card} /></div>;
  const free = t("tag", { n: card.free });
  return (
    <div className="relative min-w-0">
      <div inert className={cn("transition-opacity", card.free === 0 && !selected && "opacity-50")}><CardTile card={card} /></div>
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-disabled={off || undefined}
        aria-label={`${t("one", { name: card.printing.name.text })}, ${words(card.lang)}, ${free}`}
        onClick={() => onToggle(card.holdingId)}
        className={cn(
          "absolute -inset-1.5 flex items-start rounded-xl border-2 p-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/60 aria-disabled:cursor-default",
          selected ? "border-primary bg-primary/15" : "border-transparent not-aria-disabled:hover:border-foreground/25",
        )}
      >
        <span className="flex h-6 items-center gap-1.5 rounded-full border bg-popover pr-2 pl-1 text-xs text-popover-foreground shadow-sm">
          <span className={cn("flex size-4 items-center justify-center rounded-full border", selected ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/60", off && "opacity-40")}>
            {selected && <CheckIcon className="size-3" />}
          </span>
          {free}
        </span>
      </button>
    </div>
  );
}
