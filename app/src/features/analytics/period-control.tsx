"use client";
import { CalendarDaysIcon } from "lucide-react";
import { useState } from "react";
import { enGB, it } from "react-day-picker/locale";
import { Bone } from "@/components/app/bones.tsx";
import { useFrame } from "@/components/app/frame.tsx";
import { RangePicker } from "@/components/charts/range-picker.tsx";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import type { OutputOf } from "@/contracts/core.ts";
import type { headline } from "@/contracts/analytics.ts";
import { useFormat, useLanguage, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { usePeriod } from "./use-period.ts";

export type PeriodShown = OutputOf<typeof headline>["period"];

/** The last days, counted from today. */
export function LastDays() {
  const { settings: { defaultRange } } = useFrame();
  const { chosen, choose } = usePeriod();
  return <RangePicker value={!chosen ? defaultRange : "days" in chosen ? chosen.days : null} onChange={(days) => choose({ days })} />;
}

// The calendar works with the dates of the browser, and the app with days that have no time zone.
const dateOf = (day: string) => new Date(`${day}T00:00:00`);
const dayOf = (date: Date) => date.toLocaleDateString("sv-SE");

/** The two days in use, and a calendar to choose others. */
export function TwoDates({ period: { first, from, to, today } }: { period: PeriodShown }) {
  const t = useT("analytics.period");
  const language = useLanguage();
  const { dayShort, dayMedium } = useFormat();
  const { chosen, choose } = usePeriod();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null); // the first day is chosen, and the second one not yet
  const byHand = chosen !== null && "from" in chosen;
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const label = from === to ? dayMedium(to) : t("fromTo", { from: sameYear ? dayShort(from) : dayMedium(from), to: dayMedium(to) });
  const pick = (day: string) => {
    if (start === null) return setStart(day);
    choose(day < start ? { from: day, to: start } : { from: start, to: day });
    setStart(null);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); setStart(null); }}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            aria-label={`${t("choose")}. ${label}`}
            title={t("choose")}
            className={cn("bg-card text-xs dark:bg-card dark:hover:bg-muted", byHand ? "border-primary dark:border-primary" : "text-muted-foreground")}
          />
        }
      >
        <CalendarDaysIcon aria-hidden />
        {label}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto gap-1">
        <PopoverHeader className="px-2 pt-1">
          <PopoverTitle>{t("title")}</PopoverTitle>
          <PopoverDescription aria-live="polite">{t(start === null ? "first" : "last")}</PopoverDescription>
        </PopoverHeader>
        <Calendar
          mode="range"
          locale={language === "it" ? it : enGB}
          today={dateOf(today)}
          defaultMonth={dateOf(to)}
          startMonth={dateOf(first)}
          endMonth={dateOf(today)}
          disabled={{ before: dateOf(first), after: dateOf(today) }}
          selected={start === null ? { from: dateOf(from), to: dateOf(to) } : { from: dateOf(start) }}
          onSelect={(_, day) => pick(dayOf(day))}
          className="[--cell-size:--spacing(9)] sm:[--cell-size:--spacing(8)]"
        />
        <p className="px-2 pb-1 text-xs text-muted-foreground">{t("limit", { date: dayMedium(first) })}</p>
      </PopoverContent>
    </Popover>
  );
}

export const DatesBone = () => <Bone className="h-8 w-44 rounded-lg" />;
