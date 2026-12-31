"use client";
import type { z } from "zod";
import { CardBone, WordBone } from "@/components/app/bones.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { CardLink } from "@/components/cards/card-link.tsx";
import { SetMark } from "@/components/cards/set-picture.tsx";
import type { form } from "@/contracts/copies.ts";
import type { OutputOf } from "@/contracts/core.ts";
import type { CardLanguage } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";

export type Card = Pick<OutputOf<typeof form>, "printing" | "otherName" | "owned">;

/** The card of the form: its picture in the language `lang`, when there is one, its names, its set. Null while only its number is known. */
export function CardHead({ card, lang }: { card: Card | null; lang?: z.output<typeof CardLanguage> }) {
  const t = useT("cardSearch");
  const { integer } = useFormat();
  if (!card) {
    return (
      <div aria-hidden className="flex items-start gap-4">
        <CardBone className="w-20 shrink-0 sm:w-24" />
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-tight font-semibold"><WordBone chars={16} /></p>
          <p className="mt-1.5 text-xs"><WordBone chars={24} /></p>
        </div>
      </div>
    );
  }
  const { printing, otherName, owned } = card;
  const { game, set, code, rarity } = printing;
  return (
    <div className="flex items-start gap-4">
      <CardArt card={printing} lang={lang} className="w-20 shrink-0 sm:w-24" />
      <div className="min-w-0 flex-1">
        <h3 className="text-lg leading-tight font-semibold wrap-anywhere"><CardLink card={printing} /></h3>
        {otherName && <p className="text-sm text-muted-foreground"><Name of={otherName} /></p>}
        <p className="collector-line mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <GameMark game={game} className="size-3.5" />
          {set.symbol && <SetMark set={set} className="size-4" />}
          <Name of={set.name} />
          <span>{code}</span>
          {rarity && <span>{rarity.name}</span>}
        </p>
        {owned > 0 && <p className="mt-1.5 text-xs">{t("owned", { n: integer(owned) })}</p>}
      </div>
    </div>
  );
}
