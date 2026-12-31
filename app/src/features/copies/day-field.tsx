"use client";
import { TriangleAlertIcon } from "lucide-react";
import { useId, useState } from "react";
import type { z } from "zod";
import { useFrame } from "@/components/app/frame.tsx";
import { Segmented } from "@/components/app/segmented.tsx";
import { Input } from "@/components/ui/input";
import type { SetBrief } from "@/contracts/cards-in-common.ts";
import { FIRST_DAY } from "@/contracts/values.ts";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { dayBefore, dayProblem, type ChosenDay } from "./days.ts";

/** Today, yesterday, a week ago, or any day before. */
export function DayField({ label, day, onChange }: { label: string; day: ChosenDay; onChange: (day: ChosenDay) => void }) {
  const t = useT("copies.day");
  const { today } = useFrame();
  const id = useId();
  const [typing, setTyping] = useState(false); // while a year is being typed the date is wrong for a moment
  const problem = typing ? null : dayProblem(day, today);
  const choose = (next: string) => onChange(next === today ? null : next);
  const shown = day ?? today;
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <Segmented
          wrap
          label={label}
          value={shown}
          onChange={choose}
          options={[{ value: today, label: t("today") }, { value: dayBefore(today, 1), label: t("yesterday") }, { value: dayBefore(today, 7), label: t("week") }]}
        />
        <Input
          type="date"
          aria-label={t("another")}
          aria-invalid={problem !== null || undefined}
          aria-describedby={problem ? id : undefined}
          min={FIRST_DAY}
          max={today}
          value={shown}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          onChange={(event) => choose(event.target.value)}
          className="w-40"
        />
      </div>
      {problem && <p id={id} role="alert" className="text-xs text-destructive">{t(problem)}</p>}
    </div>
  );
}

/** Says that the day is before the set came out. It stops nothing: there are releases before the date, and the sources can be wrong. */
export function ReleaseWarning({ set: { name, releasedOn }, day }: { set: z.output<typeof SetBrief>; day: ChosenDay }) {
  const t = useT("copies.day");
  const { dayLong } = useFormat();
  const { today } = useFrame();
  if (releasedOn === null || dayProblem(day, today) || (day ?? today) >= releasedOn) return null;
  return (
    <p role="status" className="flex items-start gap-2 text-sm">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      {t("unreleased", { set: name.text, date: dayLong(releasedOn) })}
    </p>
  );
}
