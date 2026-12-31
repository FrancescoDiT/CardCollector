import type { ReactNode } from "react";
import type { z } from "zod";
import { Price } from "@/components/app/amount.tsx";
import { WordBone } from "@/components/app/bones.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CodeLine } from "@/components/cards/code-line.tsx";
import type { PrintingBrief } from "@/contracts/cards-in-common.ts";

/** The card of a form, with its price of today. `price` is undefined while nobody knows it. */
export function ChosenCard({ card, line, label, price, mark, children }: {
  card: z.output<typeof PrintingBrief>;
  /** After its code: the rarity, or the version. */
  line: ReactNode;
  label: string;
  price: string | null | undefined;
  mark?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <CardArt card={card} size="small" className="w-14 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium"><Name of={card.name} /></p>
        <CodeLine card={card}>{line}</CodeLine>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="text-muted-foreground">{label}</span>
          {price === undefined ? <WordBone chars={7} /> : <Price value={price} className="font-semibold" />}
          {mark}
        </p>
      </div>
      {children}
    </div>
  );
}
