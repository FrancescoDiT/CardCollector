"use client";
import type { z } from "zod";
import { CARD_CORNERS, CARD_RATIO } from "@/components/app/bones.tsx";
import { Name } from "@/components/app/name.tsx";
import type { Game, LocalName } from "@/contracts/values.ts";
import { cn } from "@/lib/utils.ts";

/** The edge and the paper of a card of each game, and the ink of the small line on the edge. */
const PAPER: Readonly<Record<z.output<typeof Game>, readonly [edge: string, paper: string, ink: string]>> = {
  yugioh: ["#a5592a", "#eac4a4", "#ffffff"],
  pokemon: ["#b88410", "#f3e3b4", "#1b1714"],
  magic: ["#3a3532", "#cfc6bd", "#ffffff"],
};
/** The colours fade and the words do not, so they can still be read. Opaque, because the paper lies on the edge. */
const faded = (color: string) => `color-mix(in oklab, ${color} 40%, var(--card))`;

/** The front that the app draws when a card has no picture, with what every list knows of it. It is as large as its place. */
export function CardFront({ game, name, code, number, dimmed = false }: { game: z.output<typeof Game>; name: z.output<typeof LocalName>; code: string; number: string; dimmed?: boolean }) {
  const [edge, paper, ink] = dimmed ? [faded(PAPER[game][0]), faded(PAPER[game][1]), "var(--foreground)"] : PAPER[game];
  return (
    <div className={cn("@container w-full overflow-hidden", dimmed ? "text-foreground grayscale" : "text-[#1b1714]")} style={{ aspectRatio: CARD_RATIO, borderRadius: CARD_CORNERS }}>
      <div className="flex size-full flex-col p-[5%]" style={{ background: edge }}>
        <div className="flex min-h-0 flex-1 flex-col gap-[3cqw] rounded-[2cqw] p-[3cqw]" style={{ background: paper }}>
          <span className="line-clamp-2 text-[7.5cqw] leading-tight font-bold font-stretch-[85%]"><Name of={name} /></span>
          {/* The word `size-` is needed: inside a button or a row of a menu every other svg becomes an icon of 16 px. */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="size-full min-h-0 flex-1 rounded-[1cqw]" style={{ background: `linear-gradient(160deg, ${paper}, ${edge})` }} aria-hidden>
            <g fill="none" stroke={paper} opacity="0.6">
              {[44, 33, 22, 11].map((r, i) => <circle key={r} cx="50" cy="54" r={r} strokeWidth={1.4 - i * 0.2} />)}
              <path d="M50 14 88 80H12Z" strokeWidth="1.2" />
            </g>
          </svg>
        </div>
        <span className="flex justify-between pt-[2.5cqw] text-[4.8cqw] leading-none font-medium font-stretch-[80%]" style={{ color: ink }}>
          <span>{number}</span>
          <span className="uppercase">{code}</span>
        </span>
      </div>
    </div>
  );
}
