"use client";
import type { ReactNode } from "react";
import type { z } from "zod";
import { Bone, CARD_CORNERS, CardBone } from "@/components/app/bones.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import type { PrintingBrief } from "@/contracts/cards-in-common.ts";
import { useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import type { OneGame } from "./limits.ts";
import { allOrSome, GameMarks, hueStyle } from "./marks.tsx";

/** Left, right, centre: the first card, the most precious one, is drawn last and on top. */
const FAN = [
  { card: 1, left: "4%", rotate: "-9deg", top: "17%" },
  { card: 2, left: "46%", rotate: "9deg", top: "17%" },
  { card: 0, left: "25%", rotate: "0deg", top: "5%" },
];
const COVER = "@container relative flex aspect-[4/5] w-full overflow-hidden rounded-r-xl rounded-l-[5px] border";

/** A cover without its colour, its name and its cards. */
export function CoverBones() {
  return (
    <div aria-hidden className={cn(COVER, "bg-card")}>
      <span className="w-[8%] shrink-0 border-r bg-muted" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="px-[6cqw] pt-[6cqw]"><Bone className="h-4 w-3/4" /><Bone className="mt-2.5 h-3 w-2/5" /></div>
        <div className="relative mt-[3cqw] min-h-0 flex-1">
          {FAN.map(({ card, ...place }) => <span key={card} className="absolute w-[50%] border border-card" style={{ ...place, borderRadius: CARD_CORNERS }}><CardBone /></span>)}
        </div>
        <div className="relative z-10 border-t bg-card px-[6cqw] py-[4cqw]">
          <div className="flex h-5 items-center justify-between"><Bone className="h-3 w-14" /><Bone className="h-3 w-12" /></div>
        </div>
      </div>
    </div>
  );
}

/** A closed binder from the front: the spine, the name, the cards in the front pocket, and `children` printed on it. `games` are the ones of `gamesOf`. */
export function BinderCover({ name, hue, games, custom, top, children }: {
  name: string;
  hue: number;
  games: readonly OneGame[];
  /** It completes a custom set. */
  custom: boolean;
  /** Up to three, the first one goes in the middle. */
  top: readonly z.output<typeof PrintingBrief>[];
  children?: ReactNode;
}) {
  const t = useT("collections.cover");
  const words = useT("common.game");
  return (
    <div
      style={hueStyle(hue)}
      className={cn(
        COVER,
        "border-[oklch(0.72_0.05_var(--h))] bg-[oklch(0.885_0.042_var(--h))] text-[oklch(0.25_0.035_var(--h))] shadow-sm dark:border-[oklch(0.45_0.045_var(--h))] dark:bg-[oklch(0.335_0.045_var(--h))] dark:text-[oklch(0.955_0.015_var(--h))]",
      )}
    >
      <span
        aria-hidden
        className="flex w-[8%] shrink-0 flex-col items-center justify-between border-r border-[oklch(0.62_0.06_var(--h))] bg-[oklch(0.72_0.065_var(--h))] py-[14%] dark:border-[oklch(0.2_0.03_var(--h))] dark:bg-[oklch(0.255_0.042_var(--h))]"
      >
        {[0, 1, 2].map((ring) => <i key={ring} className="size-[4cqw] rounded-full bg-[oklch(0.45_0.05_var(--h))] dark:bg-[oklch(0.6_0.04_var(--h))]" />)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="px-[6cqw] pt-[6cqw]">
          <p className="title-wide line-clamp-2 text-sm leading-tight font-semibold wrap-anywhere @[13rem]:text-lg">{name}</p>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] @[13rem]:text-xs">
            <GameMarks games={allOrSome(games)} className="size-3" />
            <span className="truncate opacity-85">{custom ? t("custom") : words(games.length === 1 ? games[0]! : "all")}</span>
          </p>
        </div>
        <div aria-hidden className="relative mt-[3cqw] min-h-0 flex-1">
          {FAN.map(({ card, ...place }) => (
            <span key={card} className="absolute w-[50%] transition-[translate] duration-300 ease-out group-hover:-translate-y-[6%] motion-reduce:transition-none" style={place}>
              {top[card] ? <CardArt card={top[card]} className="shadow-md" /> : top.length === 0 && (
                <span className="block aspect-[63/88] rounded-md border border-dashed border-current bg-[oklch(0.86_0.045_var(--h))] opacity-50 dark:bg-[oklch(0.36_0.045_var(--h))]" />
              )}
            </span>
          ))}
        </div>
        <div className="relative z-10 border-t border-[oklch(0.72_0.05_var(--h))] bg-[oklch(0.835_0.052_var(--h))] px-[6cqw] py-[4cqw] text-xs dark:border-[oklch(0.45_0.045_var(--h))] dark:bg-[oklch(0.29_0.045_var(--h))]">
          {children}
        </div>
      </div>
    </div>
  );
}
