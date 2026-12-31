"use client";
import type { z } from "zod";
import { Segmented } from "@/components/app/segmented.tsx";
import { Range } from "@/contracts/values.ts";
import { useT } from "@/i18n/use-t.ts";

export type Days = z.output<typeof Range>;
const RANGES = [...Range.values].map((days) => ({ days, name: `${days}` as const }));

/** The period of a chart. It starts from `defaultRange` of the settings. With null none is marked, because the person has chosen two dates. */
export function RangePicker({ value, onChange }: { value: Days | null; onChange: (days: Days) => void }) {
  const t = useT("common");
  return <Segmented<Days | null> label={t("date")} value={value} onChange={(days) => { if (days) onChange(days); }} options={RANGES.map(({ days, name }) => ({ value: days, label: t(`range.${name}`) }))} />;
}
