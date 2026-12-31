"use client";
// The small line under the name of a card in a row, like the one printed at the bottom of a real card.
import type { ReactNode } from "react";
import type { z } from "zod";
import type { PrintingBrief } from "@/contracts/cards-in-common.ts";
import type { Copy } from "@/contracts/copies.ts";
import { useLanguage, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import { SetMark } from "./set-picture.tsx";

type Card = Pick<z.output<typeof PrintingBrief>, "game" | "set" | "code">;

/** The number alone, where the set is already written. The one of Yu-Gi-Oh! is the whole code, as the server gives it for that row. */
export const numberOf = ({ game, code, number }: Pick<z.output<typeof PrintingBrief>, "game" | "code" | "number">) => (game === "yugioh" ? code : number);

/** The symbol of the set and the code of the card. A code of Yu-Gi-Oh! already starts with the one of its set. */
export function CodeLine({ card: { game, set, code }, className, children }: { card: Card; className?: string; children?: ReactNode }) {
  return (
    <span className={cn("collector-line flex flex-wrap items-center gap-x-1.5 text-xs", className)}>
      {game !== "yugioh" && set.symbol && <SetMark set={set} className="size-4" />}
      <span className="shrink-0">{code}</span>
      {children}
    </span>
  );
}

/** The same for a copy, with its language, its condition and its version. Cards of Yu-Gi-Oh! with one code can differ only in the rarity. */
export function CopyLine({ copy: { printing, lang, condition, version }, children }: { copy: Pick<z.output<typeof Copy>, "printing" | "lang" | "condition" | "version">; children?: ReactNode }) {
  const t = useT("common");
  const language = useLanguage();
  return (
    <CodeLine card={printing}>
      <abbr title={t(`language.${lang}`)} className={cn("font-semibold uppercase no-underline", lang === "it" && "text-foreground")}>{lang}</abbr>
      <abbr title={t(`condition.${condition}`)} className="no-underline">{condition}</abbr>
      {version && <span>{versionWords(version, language)}</span>}
      {printing.game === "yugioh" && printing.rarity && <span>{printing.rarity.name}</span>}
      {children}
    </CodeLine>
  );
}
