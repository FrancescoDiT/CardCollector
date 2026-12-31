"use client";
import { Panel } from "@/components/app/panel.tsx";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { Note } from "./note.tsx";
import type { PeriodShown } from "./period-control.tsx";

/** In place of what compares two days, when the period has only one. */
export function OneDay({ period: { first, today } }: { period: PeriodShown }) {
  const t = useT("analytics.oneDay");
  const { dayMedium } = useFormat();
  const newHistory = first === today; // with more history another period has something to show
  return <Panel title={t(newHistory ? "title" : "periodTitle")}><Note>{newHistory ? t("text", { date: dayMedium(first) }) : t("periodText", { date: dayMedium(first) })}</Note></Panel>;
}
