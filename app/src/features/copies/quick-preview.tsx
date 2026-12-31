"use client";
import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { z } from "zod";
import { Amount, Price, useMoney } from "@/components/app/amount.tsx";
import { Bone, CardBone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { GameMark } from "@/components/app/marks.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import { Button } from "@/components/ui/button";
import type { Condition } from "@/contracts/values.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import type { QuickLine } from "@/lib/quick-entry.ts";
import { timesCopies } from "@/lib/typed-money.ts";
import { cn } from "@/lib/utils.ts";
import { versionWords } from "@/lib/version-words.ts";
import { ReleaseWarning } from "./day-field.tsx";
import type { ChosenDay } from "./days.ts";
import { languageOfCode, type Card } from "./judge-line.ts";
import { useDayPrice } from "./use-day-price.ts";

/** What the line adds if Enter is pressed now. `paid` when the person has taken the price of the day as the price paid, `onPaid` is null when it was not a purchase. */
export function QuickPreview({ line, card, version, condition, day, paid, onPaid }: {
  line: QuickLine;
  card: Card;
  version: Card["versions"][number];
  condition: z.output<typeof Condition>;
  day: ChosenDay;
  paid: boolean;
  onPaid: ((price: string | null) => void) | null;
}) {
  const t = useT("copies.quick");
  const form = useT("copies.form");
  const words = useT("common");
  const today = useT("copies.day")("today");
  const { settings: { defaultCardLang } } = useFrame();
  const { dayMedium, integer } = useFormat();
  const { hidden, full } = useMoney();
  const language = useLanguage();
  const dayPrice = useDayPrice(card.printingId, version.variantId, day);
  const typedLang = line.lang ?? languageOfCode(line, card);
  const lang = typedLang ?? defaultCardLang;
  const quantity = line.quantity ?? 1;
  const { price } = version;
  const offered = day === null ? price : typeof dayPrice === "object" && dayPrice ? dayPrice.price : null;
  const typedVersion = line.finish !== null || line.edition !== null;
  const allTyped = line.quantity !== null && typedLang !== null && line.condition !== null && line.day !== null && typedVersion;
  return (
    <div className="flex items-start gap-4">
      <CardArt card={card} className="w-20 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="min-w-0">
          <p className="font-semibold"><Name of={card.name} /></p>
          <p className="collector-line flex flex-wrap items-center gap-x-2 text-xs">
            <GameMark game={card.game} className="size-3.5" />
            <Name of={card.set.name} />
            {card.rarity && <span>{card.rarity.name}</span>}
          </p>
        </div>
        <ul className="flex flex-wrap gap-1.5">
          <Chip label={t("code")} typed>{card.code}</Chip>
          <Chip label={form("quantity")} typed={line.quantity !== null}>{words("copies", { n: quantity })}</Chip>
          <Chip label={form("lang")} typed={typedLang !== null}>{words(`language.${lang}`)}</Chip>
          <Chip label={form("condition")} typed={line.condition !== null}>{words(`condition.${condition}`)}</Chip>
          <Chip label={words("date")} typed={line.day !== null}>{day === null ? today : dayMedium(day)}</Chip>
          <Chip label={form("version")} typed={typedVersion}>{versionWords(version, language)}</Chip>
        </ul>
        <p className="text-sm">
          {day !== null && <span className="text-muted-foreground">{form("now")} </span>}
          {quantity > 1 && price !== null && <span className="text-muted-foreground">{integer(quantity)} × <Amount value={price} /> = </span>}
          <Price value={price && timesCopies(price, quantity)} className="font-semibold" />
        </p>
        {day !== null && (dayPrice === "unknown" || typeof dayPrice === "object" && dayPrice) && (
          <p className="text-sm text-muted-foreground">
            {form("onDay", { date: dayMedium(day) })}{": "}
            {dayPrice === "unknown" ? form("unknown").toLowerCase() : <><Amount value={dayPrice.price} className="text-foreground" />{dayPrice.day !== day && `, ${form("ofDay", { date: dayMedium(dayPrice.day) })}`}</>}
          </p>
        )}
        {onPaid && offered !== null && !hidden && (
          <Button
            type="button"
            variant={paid ? "secondary" : "outline"}
            size="xs"
            aria-pressed={paid}
            className="h-auto min-h-6 max-w-full self-start py-0.5 text-left whitespace-normal"
            onClick={() => onPaid(paid ? null : offered)}
          >
            {paid ? <><CheckIcon />{t("paid", { price: full(offered) })}</> : form(day === null ? "useToday" : "useThatDay", { price: full(offered) })}
          </Button>
        )}
        <ReleaseWarning set={card.set} day={day} />
        {!allTyped && <p className="text-xs text-muted-foreground">{t("defaults")}</p>}
      </div>
    </div>
  );
}

/** One piece of the line. Dashed when it comes from a default. */
const Chip = ({ label, typed, children }: { label: string; typed: boolean; children: ReactNode }) => (
  <li className={cn("inline-flex min-h-6 items-center rounded-full border px-2.5 text-xs", typed ? "bg-secondary font-medium" : "border-dashed border-muted-foreground/50 text-muted-foreground")}>
    <span className="sr-only">{label}: </span>
    {children}
  </li>
);

/** The card of a line whose code is being looked up. */
export function QuickBones() {
  return (
    <div aria-hidden className="flex items-start gap-4">
      <CardBone className="w-20 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <Bone className="h-4 w-40 max-w-full" />
        <Bone className="h-3 w-28" />
        <div className="flex flex-wrap gap-1.5">{[0, 1, 2, 3].map((i) => <Bone key={i} className="h-6 w-20 rounded-full" />)}</div>
        <Bone className="h-3.5 w-16" />
      </div>
    </div>
  );
}
