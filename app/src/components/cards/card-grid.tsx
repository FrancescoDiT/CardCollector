"use client";
// The grid where the cards of every list are, with the size that the person has chosen.
import type { ReactNode } from "react";
import { Bone, CardBone, widthOf } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { cn } from "@/lib/utils.ts";

/** The narrowest card of each size. */
export const CARD_WIDTH = { s: "7.5rem", m: "10.5rem", l: "14rem" } as const;

export function CardGrid({ children, className }: { children: ReactNode; className?: string }) {
  const { settings: { cardSize } } = useFrame();
  return (
    <div
      className={cn("grid gap-x-(--space-gap) gap-y-[calc(var(--space-gap)*1.4)]", className)}
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${CARD_WIDTH[cardSize]}, 42%), 1fr))` }} // two cards in a line on every phone
    >
      {children}
    </div>
  );
}

/** Cards that are still loading. */
export function CardGridBones({ count = 12, className }: { count?: number; className?: string }) {
  return <CardGrid className={className}>{Array.from({ length: count }, (_, i) => <CardTileBone key={i} i={i} />)}</CardGrid>;
}

/** One of them, with one shape for each line of text that the person has chosen. */
export function CardTileBone({ i }: { i: number }) {
  const { settings: { cardInfo } } = useFrame();
  return (
    <div aria-hidden className="min-w-0">
      <CardBone />
      {cardInfo !== "art" && (
        <div className="mt-2 flex flex-col gap-1.5 py-0.5">
          <Bone className="h-3.5" style={{ width: widthOf(i) }} />
          <div className="flex justify-between"><Bone className="h-3 w-[38%]" /><Bone className="h-3 w-[22%]" /></div>
          {cardInfo === "full" && <><Bone className="h-3 w-[70%]" /><Bone className="h-3 w-[45%]" /></>}
        </div>
      )}
    </div>
  );
}
