// How numbers and days are written, on the server and in the browser. The amounts are in money.ts, because only the browser writes them.
import type { Language } from "@/i18n/texts.ts";

const LOCALE = { it: "it-IT", en: "en-GB" } as const satisfies Record<Language, string>;
export const localeOf = (language: Language) => LOCALE[language];

/** The time zone of the server (WU-20), the one of "today". A moment is shown in the time zone of the person, see `MomentText`. */
export const HOME_ZONE = "Europe/Rome";

/** The day of a moment in a time zone, written as every day: "2026-12-24". */
export const dayIn = (moment: string, timeZone: string) => new Date(moment).toLocaleDateString("sv-SE", { timeZone });

/** How many days after `from` the day `to` is. */
export const daysFrom = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

function formatOf(language: Language) {
  const locale = localeOf(language);
  const number = (options: Intl.NumberFormatOptions) => {
    const format = new Intl.NumberFormat(locale, { useGrouping: "always", ...options });
    return (n: number) => format.format(n);
  };
  // A day has no time zone, so it is read and written in the same one.
  const day = (options: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
    return (iso: string) => format.format(new Date(`${iso}T00:00:00Z`));
  };
  const share = number({ style: "percent", maximumFractionDigits: 0 });
  const list = new Intl.ListFormat(locale);
  const megabytes = number({ style: "unit", unit: "megabyte", maximumFractionDigits: 1 });
  return {
    /** 1,234 */
    integer: number({ maximumFractionDigits: 0 }),
    /** A ratio with its sign: 0.12 is "+12%". */
    change: number({ style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }),
    /** A ratio that is a part of something: 0.42 is "42%", and what would be "0%" without being nothing is "<1%". */
    share: (ratio: number) => (ratio > 0 && ratio < 0.005 ? `<${share(0.01)}` : share(ratio)),
    /** 5 MB */
    size: (bytes: number) => megabytes(bytes / 1_000_000),
    /** 24 December 2026 */
    dayLong: day({ day: "numeric", month: "long", year: "numeric" }),
    /** 24 December, for what is never older than some weeks */
    dayOfMonth: day({ day: "numeric", month: "long" }),
    /** 24 Dec 2026 */
    dayMedium: day({ day: "numeric", month: "short", year: "numeric" }),
    /** 24 Dec */
    dayShort: day({ day: "numeric", month: "short" }),
    /** December 2026 */
    monthLong: day({ month: "long", year: "numeric" }),
    /** Dec 26 */
    month: day({ month: "short", year: "2-digit" }),
    /** 24 Dec 2026, 14:35 */
    moment: (iso: string, timeZone: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso)),
    /** 14:35 */
    time: (iso: string, timeZone?: string) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso)),
    /** "Dragons, Wizards and Trade binder" */
    list: (words: readonly string[]) => list.format(words),
  };
}

const formats = new Map<Language, ReturnType<typeof formatOf>>();
/** `formatIn("it").integer(1234)`. In a component of the browser `useFormat()`, in a block of the server `await getFormat()`. */
export function formatIn(language: Language) {
  const format = formats.get(language) ?? formatOf(language);
  formats.set(language, format);
  return format;
}
