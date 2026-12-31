import { useFrame } from "@/components/app/frame.tsx";
import { useFormat, useT } from "@/i18n/use-t.ts";
import { daysFrom } from "@/lib/format.ts";

const NEW_DAYS = 30;

/** What is said of the day when a set comes out, which is null as long as nobody knows it. */
export function useRelease(releasedOn: string | null) {
  const t = useT("sets");
  const words = useT("common");
  const { today } = useFrame();
  const { dayOfMonth, dayLong } = useFormat();
  const days = releasedOn === null ? null : daysFrom(today, releasedOn);
  const isOut = days !== null && days <= 0;
  return {
    isOut,
    isNew: isOut && days >= -NEW_DAYS,
    /** The day, with its year only when it is not the current one. */
    day: releasedOn && (releasedOn.slice(0, 4) === today.slice(0, 4) ? dayOfMonth : dayLong)(releasedOn),
    /** "Out in 3 days", "Out since 4 December". The year is not there, because it is said nearby. */
    when: days === null ? t("noDate") : days >= 0 ? words("outIn", { days }) : words("outSince", { date: dayOfMonth(releasedOn!) }),
  };
}
