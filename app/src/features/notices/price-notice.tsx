"use client";
import type { z } from "zod";
import { useMoney } from "@/components/app/amount.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { Name } from "@/components/app/name.tsx";
import { CardArt } from "@/components/cards/card-art.tsx";
import type { AlertNotice, WishNotice } from "@/contracts/notices.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { versionWords } from "@/lib/version-words.ts";
import { NoticeLine, type LineProps } from "./notice-line.tsx";

export type Reached = z.output<typeof AlertNotice> | z.output<typeof WishNotice>;

/** A price that was reached. */
export function PriceNotice({ notice, ...line }: { notice: Reached } & LineProps) {
  const { key, printing, variantId, version, price, limit } = notice;
  const t = useT("notices");
  const language = useLanguage();
  const { dayShort } = useFormat();
  const { today } = useFrame();
  const { full } = useMoney(price.currency);
  const day = "day" in key ? key.day : today;
  const when = day === today ? t("today") : t("on", { day: dayShort(day) });
  return (
    <NoticeLine
      {...line}
      noticeKey={key}
      href={`/cards/${printing.printingId}?variant=${variantId}`}
      picture={<span aria-hidden className="w-full"><CardArt card={printing} size="small" /></span>}
      title={<><Name of={printing.name} />{version && `, ${versionWords(version, language)}`}</>}
      text={t("direction" in notice ? notice.direction : "wish", { when, price: full(price.amount), limit: full(limit.amount) })}
    />
  );
}
