"use client";
import { useMoney } from "@/components/app/amount.tsx";
import { Name } from "@/components/app/name.tsx";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/use-t.ts";
import type { Card, Verdict } from "./judge-line.ts";

/** The cards of one code. A press takes the line with that card. */
export function QuickChoice({ verdict: { cards, why }, onChoose }: { verdict: Extract<Verdict, { kind: "choose" }>; onChoose: (card: Card) => void }) {
  const none = useT("common.price")("none");
  const { full } = useMoney();
  return (
    <ul className="flex flex-wrap gap-1.5">
      {cards.map((card) => (
        <li key={card.printingId}>
          <Button type="button" variant="outline" size="sm" className="h-auto min-h-7 py-1 text-left whitespace-normal" onClick={() => onChoose(card)}>
            <span>
              {why !== "manyRarities" && <><Name of={card.name} />{card.rarity && " · "}</>}
              {card.rarity?.name ?? (why === "manyRarities" && card.code)}{" "}
              <span className="font-normal text-muted-foreground tabular-nums">{card.lowest === null ? none : full(card.lowest)}</span>
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
