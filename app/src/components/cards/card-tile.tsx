"use client";
import type { z } from "zod";
import { Price } from "@/components/app/amount.tsx";
import { AppLink } from "@/components/app/app-link.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Name } from "@/components/app/name.tsx";
import type { OwnedCard } from "@/contracts/cards.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import { CardArt } from "./card-art.tsx";
import { CardHover } from "./card-hover.tsx";
import { numberOf } from "./code-line.tsx";
import { SetMark } from "./set-picture.tsx";

export type Owned = z.output<typeof OwnedCard>;

/** The language of a copy. Italian stands out, because the cards of the house are of both languages. */
export function LangTag({ lang }: { lang: Owned["lang"] }) {
  const t = useT("common.language");
  return <abbr title={t(lang)} className={cn("font-semibold uppercase no-underline", lang === "it" && "text-foreground")}>{lang}</abbr>;
}

/** One kind of copy in a `CardGrid`, with as much text as the person has chosen. */
export function CardTile({ card: { printing, version, lang, condition, copies, free, price } }: { card: Owned }) {
  const t = useT("cards");
  const language = useLanguage();
  const { integer } = useFormat();
  const { settings: { cardInfo } } = useFrame();
  const { set, rarity } = printing;
  const number = numberOf(printing);
  // The number of a Yu-Gi-Oh! card already starts with the code of its set.
  const inSet = set.symbol || printing.game === "yugioh" || !set.code ? number : `${set.code} ${number}`;
  return (
    <AppLink prefetch={false} href={`/cards/${printing.printingId}`} className="block min-w-0 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
      <span className="relative block">
        <CardHover shiny={version.finish !== "normal" || (rarity?.tier ?? 1) >= 4}><CardArt card={printing} /></CardHover>
        {copies > 1 && (
          <span
            role="img"
            aria-label={t("copies", { n: integer(copies) })}
            className="absolute -top-2 -right-2 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-background bg-foreground px-1.5 text-xs font-semibold text-background tabular-nums"
          >
            {integer(copies)}
          </span>
        )}
      </span>
      {cardInfo !== "art" && (
        <span className="mt-2 block min-w-0">
          <span className="block truncate text-sm font-medium"><Name of={printing.name} /></span>
          <span className="collector-line flex items-center gap-1.5 text-xs">
            {set.symbol && printing.game !== "yugioh" && <SetMark set={set} className="size-3.5" />}
            <span className="truncate">{inSet}</span>
            <LangTag lang={lang} />
            <Price value={price} className={cn("ml-auto shrink-0", price !== null && "text-foreground")} />
          </span>
          {cardInfo === "full" && (
            // Two lines, so the free copies are still there when the card is small and the rarity long.
            <>
              <span className="collector-line mt-0.5 block truncate text-xs">{[rarity?.name, versionWords(version, language)].filter(Boolean).join(" · ")}</span>
              <span className="collector-line mt-0.5 block truncate text-xs">{t("freeOf", { condition, free: integer(free), copies: integer(copies) })}</span>
            </>
          )}
        </span>
      )}
    </AppLink>
  );
}
