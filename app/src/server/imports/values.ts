// What the cells of a row say, one function for each value and no database (WU-52, step 5). What cannot be read is a problem of the row, and its field keeps
// the value used when the file says nothing.
import "server-only";
import type { z } from "zod";
import type { Version } from "@/contracts/cards-in-common.ts";
import type { ImportProblem } from "@/contracts/imports.ts";
import { ArrivalKind, FIRST_DAY, type CardLanguage, type Condition, type Currency, type Edition, type Finish, type Money } from "@/contracts/values.ts";
import { versionFor } from "@/lib/quick-entry.ts";
import { amountFrom } from "@/lib/typed-money.ts";
import { detailWords } from "@/lib/version-words.ts";
import type { Field, Fields } from "./columns.ts";
import { cut } from "./text.ts";
import { CONDITIONS, EDITIONS, FINISHES, KINDS, LANGUAGES, letters, NO, YES } from "./words.ts";

/** The cells of the columns in use that are not empty. */
export type Raw = Partial<Record<Field, string>>;
export type Problem = z.input<typeof ImportProblem>;
export type Lang = z.output<typeof CardLanguage>;
type Kind = z.output<typeof ArrivalKind>;
type OneVersion = z.output<typeof Version>;

const MOST_LETTERS = 200;

export function rawOf(cells: readonly string[], fields: Fields): Raw {
  const raw: Raw = {};
  for (const [i, field] of fields.entries()) {
    // The export puts a quote mark before a text that a spreadsheet would run as a formula
    const text = (cells[i] ?? "").replace(/^'(?=[=+\-@\t\r\n])/, "").trim();
    if (field && text !== "") raw[field] = cut(text, MOST_LETTERS);
  }
  return raw;
}

// ---------- days ----------

const SHORT = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T].*)?$/;
const YEAR_FIRST = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?:[ T].*)?$/;

/** Null when it is not a day of the calendar. */
function calendarDay(year: string, month: string, day: string): string | null {
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const time = Date.parse(`${iso}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(iso) ? iso : null;
}

/** Whether the month comes first in these dates. Null when all of them can be read in both ways. */
export function monthFirstIn(dates: Iterable<string>): boolean | null {
  let month = false;
  for (const text of dates) {
    const [, one, two, year] = SHORT.exec(text) ?? [];
    if (!one || !two || !year) continue;
    const [dayFirst, monthFirst] = [calendarDay(year, two, one), calendarDay(year, one, two)];
    if (dayFirst && !monthFirst) return false;
    if (monthFirst && !dayFirst) month = true;
  }
  return month ? true : null;
}

function dayFrom(text: string, monthFirst: boolean): string | null {
  const [, year, month, day] = YEAR_FIRST.exec(text) ?? [];
  if (year) return calendarDay(year, month!, day!);
  const [, one, two, last] = SHORT.exec(text) ?? [];
  return last ? calendarDay(last, monthFirst ? one! : two!, monthFirst ? two! : one!) : null;
}

// ---------- the version ----------

/** What the file says of the version. Null is nothing. */
export type Wanted = {
  finish: z.output<typeof Finish> | null;
  edition: z.output<typeof Edition> | null;
  /** The columns that say them: "Version" can have either. */
  from: { finish: Field; edition: Field };
  /** The stamp and the pattern, only their letters. */
  stamp: string | null;
  jumbo: boolean;
};

export function wantedIn(raw: Raw): { wanted: Wanted; unread: Field[] } {
  const detail = raw.detail ?? "";
  const wanted: Wanted = {
    finish: null, edition: null, from: { finish: "finish", edition: "edition" },
    stamp: letters(detail.replace(/\bjumbo\b/gi, "")) || null, jumbo: /\bjumbo\b/i.test(detail),
  };
  const unread: Field[] = [];
  for (const field of ["finish", "edition"] as const) {
    const word = letters(raw[field] ?? "");
    if (raw[field] === undefined) continue;
    const said = YES.has(word) ? true : NO.has(word) ? false : null;
    const finish = FINISHES.get(word) ?? (field === "finish" && said !== null ? (said ? "foil" : "normal") : undefined);
    const edition = EDITIONS.get(word) ?? (field === "edition" && said !== null ? (said ? "first" : "none") : undefined);
    if (finish) [wanted.finish, wanted.from.finish] = [finish, field];
    else if (edition) [wanted.edition, wanted.from.edition] = [edition === "none" ? null : edition, field];
    else unread.push(field);
  }
  return { wanted, unread };
}

/** The words of the app in both languages, and the ones of the source. */
const stampsOf = ({ detail }: OneVersion) => [detail, detailWords(detail, "en").join(" "), detailWords(detail, "it").join(" ")].map(letters);

/** The version of the card that the file asks, the first one when it asks nothing. Otherwise the column that asks for one that the catalogue does not have. */
export function versionIn(versions: readonly OneVersion[], { finish, edition, from, stamp, jumbo }: Wanted): OneVersion | Field {
  const fitting = versions.filter((version) => (!jumbo || version.size === "jumbo") && (stamp === null || stampsOf(version).includes(stamp)));
  if (fitting.length === 0) return "detail";
  return versionFor(fitting, { finish, edition }) ?? (versionFor(fitting, { finish, edition: null }) ? from.edition : from.finish);
}

// ---------- all of them ----------

/** What is used when the file says nothing, and how its dates and its prices are written. */
export type Defaults = {
  lang: Lang;
  condition: z.output<typeof Condition>;
  day: string;
  kind: Kind;
  currency: z.output<typeof Currency>;
  monthFirst: boolean;
  today: string;
};

export type Values = {
  quantity: number;
  /** Null when the file does not say it: then the code of the card can. */
  lang: Lang | null;
  condition: z.output<typeof Condition>;
  paid: z.output<typeof Money> | null;
  day: string;
  kind: Kind;
  wanted: Wanted;
  problems: Problem[];
};

const QUANTITY = /^x?\s*([1-9]\d{0,3})(?:[.,]0{1,2})?\s*x?$/i;
const EURO = /€|euros?|eur/gi;
const DOLLAR = /us\$|\$|usd/gi;

/** Null when it is not an amount, or when it is in another currency. */
function moneyFrom(text: string, usual: Defaults["currency"]): z.output<typeof Money> | null {
  const [euro, dollar] = [text.search(EURO) >= 0, text.search(DOLLAR) >= 0];
  const amount = euro && dollar ? null : amountFrom(text.replace(euro ? EURO : DOLLAR, ""));
  return amount === null ? null : { amount, currency: euro ? "EUR" : dollar ? "USD" : usual };
}

const isArrival = (kind: string): kind is Kind => (ArrivalKind.options as readonly string[]).includes(kind);

export function readValues(raw: Raw, defaults: Defaults): Values {
  const { wanted, unread } = wantedIn(raw);
  const problems: Problem[] = unread.map((field) => ({ field, problem: "version" }));
  const wrong = (field: Field, problem: Problem["problem"]) => void problems.push({ field, problem });

  const quantity = raw.quantity === undefined ? 1 : Number(QUANTITY.exec(raw.quantity)?.[1] ?? 0);
  if (quantity === 0) wrong("quantity", "quantity");

  const lang = raw.language === undefined ? null : LANGUAGES.get(letters(raw.language));
  if (lang === undefined) wrong("language", "language");

  const condition = raw.condition === undefined ? defaults.condition : CONDITIONS.get(letters(raw.condition));
  if (!condition) wrong("condition", "condition");

  const written = raw.date === undefined ? defaults.day : dayFrom(raw.date, defaults.monthFirst);
  const day = written !== null && written >= FIRST_DAY && written <= defaults.today ? written : null;
  if (day === null) wrong("date", written !== null && written > defaults.today ? "future" : "date");

  const said = raw.kind === undefined ? null : KINDS.get(letters(raw.kind));
  if (said === undefined) wrong("kind", "kind");
  else if (said !== null && !isArrival(said)) wrong("kind", "out");

  // Only a purchase has a price (`movement_price_ck`), so a price says that it is one when nothing else says how the copy came in
  let kind = said && isArrival(said) ? said : null;
  const paid = raw.price === undefined || (kind !== null && kind !== "purchase") ? undefined : moneyFrom(raw.price, defaults.currency);
  if (paid === null) wrong("price", "price");
  kind ??= paid ? "purchase" : defaults.kind;

  return { quantity: quantity || 1, lang: lang ?? null, condition: condition ?? defaults.condition, paid: paid ?? null, day: day ?? defaults.day, kind, wanted, problems };
}
