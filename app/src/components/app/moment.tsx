"use client";
import { useSyncExternalStore } from "react";
import { useFormat } from "@/i18n/use-t.ts";
import { dayIn, HOME_ZONE } from "@/lib/format.ts";

const never = () => () => {};
/** The time zone of the person. The server does not know it, so its page has the one of the server. */
const useZone = () => useSyncExternalStore(never, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => HOME_ZONE);

/** The day of a moment where the person is, for the formats of a day: `dayMedium(dayOf(registeredAt))`. */
export function useDayOf() {
  const zone = useZone();
  return (moment: string) => dayIn(moment, zone);
}

/** A moment with its hour, where the person is. A day without an hour is `useFormat().dayMedium(day)`. */
export function MomentText({ value }: { value: string }) {
  const zone = useZone();
  return <time dateTime={value}>{useFormat().moment(value, zone)}</time>;
}
