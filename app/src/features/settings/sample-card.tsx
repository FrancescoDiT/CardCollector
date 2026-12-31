"use client";
import { Price } from "@/components/app/amount.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardFront } from "@/components/cards/card-front.tsx";
import { CARD_WIDTH } from "@/components/cards/card-grid.tsx";
import { CardHover } from "@/components/cards/card-hover.tsx";
import { useT } from "@/i18n/use-t.ts";

/** An invented card, so the example is there also with an empty binder. */
const NAME = { it: { text: "Drago di carta", lang: "it" }, en: { text: "Paper Dragon", lang: "en" } } as const;
const CARD = { game: "magic", code: "ccd", number: "110" } as const;

/** One card as the lists show it: size, text under it and what it does under the mouse. */
export function SampleCard() {
  const t = useT("settings");
  const common = useT("common");
  const { settings: { cardSize, cardInfo, defaultCardLang, defaultCondition, uiLang } } = useFrame();
  const name = NAME[uiLang];
  return (
    <>
      <div className="max-w-full" style={{ width: CARD_WIDTH[cardSize] }}>
        <CardHover shiny><CardFront {...CARD} name={name} /></CardHover>
        {cardInfo !== "art" && (
          <div className="mt-2 min-w-0">
            <p className="truncate text-sm font-medium"><Name of={name} /></p>
            <p className="collector-line flex items-center gap-1.5 text-xs">
              <span className="truncate uppercase">{CARD.code} {CARD.number}</span>
              <span className="font-semibold uppercase">{defaultCardLang}</span>
              <span className="ml-auto text-foreground"><Price value="3.50" /></span>
            </p>
            {cardInfo === "full" && <p className="collector-line mt-0.5 truncate text-xs">{common("finish.foil")} · {common(`condition.${defaultCondition}`)}</p>}
            {cardInfo === "full" && <p className="collector-line mt-0.5 truncate text-xs">{common("copies", { n: 2 })}</p>}
          </div>
        )}
      </div>
      <figcaption className="text-xs text-muted-foreground">{t("example")}</figcaption>
    </>
  );
}
