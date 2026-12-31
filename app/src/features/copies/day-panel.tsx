"use client";
import { CalendarClockIcon } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { useFrame } from "@/components/app/frame.tsx";
import { Panel } from "@/components/app/panel.tsx";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { cn } from "@/lib/utils.ts";
import { DayField } from "./day-field.tsx";
import { isPast, type ChosenDay } from "./days.ts";

const Past = createContext<{ day: string; n: number } | null>(null);

/** The day of every copy that the page adds, however it is added. `one` for the page that adds a single copy. `counts` is the block of `CountsFrom`. */
export function DayPanel({ day, onChange, one = false, counts }: { day: ChosenDay; onChange: (day: ChosenDay) => void; one?: boolean; counts: ReactNode }) {
  const t = useT("copies.day");
  const { today } = useFrame();
  const { dayLong } = useFormat();
  const n = one ? 1 : 2; // the texts for one copy, or for more
  const past = isPast(day, today);
  return (
    <Panel title={t("title", { n })} description={one ? undefined : t("hint")} className={cn(past && "border-primary")}>
      <DayField label={t("title", { n })} day={day} onChange={onChange} />
      {past && (
        <div role="status" className="mt-4 flex items-start gap-2.5 rounded-lg bg-muted p-3 text-sm">
          <CalendarClockIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="font-medium">{t("past", { n, date: dayLong(day) })}</p>
            <Past value={{ day, n }}>{counts}</Past>
          </div>
        </div>
      )}
    </Panel>
  );
}

/** From which day the copies count in the value chart: before the first saved prices there is no value. */
export function CountsText({ pricesSince }: { pricesSince: string | null }) {
  const t = useT("copies.day");
  const { dayLong } = useFormat();
  const { day, n } = useContext(Past)!;
  return (
    <p className="mt-0.5 text-muted-foreground">
      {pricesSince === null ? t("noPrices", { n }) : day < pricesSince ? t("countsLater", { n, first: dayLong(pricesSince) }) : t("counts", { n })}
    </p>
  );
}
