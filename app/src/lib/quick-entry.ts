// The quick entry reads a line such as "LOB-005 x3 it nm 14/02/2025". The browser sends only the code, and keeps the rest until the cards arrive.
import type { z } from "zod";
import { FIRST_DAY, type CardLanguage, type Condition, type Edition, type Finish } from "@/contracts/values.ts";

type Lang = z.output<typeof CardLanguage>;
type Words<Value> = ReadonlyMap<string, Value>;

export type QuickLine = {
  /** What `catalogue.byCode` asks. Null as long as there is no code. */
  code: { set: string; number: string | null } | null;
  quantity: number | null;
  lang: Lang | null;
  condition: z.output<typeof Condition> | null;
  finish: z.output<typeof Finish> | null;
  edition: z.output<typeof Edition> | null;
  /** "2025-02-14". Null without a day, and with one that cannot be. */
  day: string | null;
  /** Why the day that was typed cannot be: it is not in the calendar, it is after today, or no card existed yet. */
  wrongDay: "unknown" | "future" | "early" | null;
  /** The words that are left: a rarity (`withRarity`), or a mistake. */
  rest: string[];
};

const LANGUAGES: Words<Lang> = new Map(Object.entries({
  it: "it", ita: "it", en: "en", eng: "en", fr: "fr", fra: "fr", de: "de", ger: "de", es: "es", esp: "es", pt: "pt", por: "pt", ja: "ja", jp: "ja", jpn: "ja", ko: "ko", kr: "ko", ru: "ru",
} as const));
const CONDITIONS: Words<z.output<typeof Condition>> = new Map(Object.entries({ mt: "MT", nm: "NM", ex: "EX", gd: "GD", lp: "LP", pl: "PL", po: "PO" } as const));
const FINISHES: Words<z.output<typeof Finish>> = new Map(Object.entries({
  normal: "normal", normale: "normal", holo: "holo", reverse: "reverse", rev: "reverse", foil: "foil", etched: "etched", lenticular: "lenticular",
  lenticolare: "lenticular", metal: "metal", metallo: "metal",
} as const));
const EDITIONS: Words<z.output<typeof Edition>> = new Map(Object.entries({
  "1st": "first", "1a": "first", "1ª": "first", first: "first", prima: "first", unlimited: "unlimited", unl: "unlimited", illimitata: "unlimited", limited: "limited", limitata: "limited",
} as const));
const NOISE = new Set(["edition", "edizione", "ed"]);

const QUANTITY = /^(?:x([1-9]\d{0,2})|([1-9]\d{0,2})x)$/i;
const DATE = /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/;
const DAY_FIRST = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;
const YEAR_FIRST = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/;

/** Reads "14/02/2025" or "2025-02-14" as a day of the contracts. Null when it is not in the calendar. */
function dayOf(text: string): string | null {
  const [year, month, day] = DAY_FIRST.exec(text)?.slice(1).reverse() ?? YEAR_FIRST.exec(text)?.slice(1) ?? [];
  if (!year) return null;
  const iso = `${year}-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`;
  const time = Date.parse(`${iso}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(iso) ? iso : null;
}

/** `today` is the day of the server. The code comes first, whatever else its word can mean: EX, MT and PL are conditions and expansions too. The other words can be in any order. */
export function readLine(line: string, today: string): QuickLine {
  const read: QuickLine = { code: null, quantity: null, lang: null, condition: null, finish: null, edition: null, day: null, wrongDay: null, rest: [] };
  const words = line.trim().replace(/\bx\s+(?=\d+(?:\s|$))/gi, "x").split(/\s+/).filter((word) => {
    const quantity = QUANTITY.exec(word);
    if (quantity) read.quantity = Number(quantity[1] ?? quantity[2]);
    else if (DATE.test(word)) {
      const day = dayOf(word);
      read.wrongDay = day === null ? "unknown" : day > today ? "future" : day < FIRST_DAY ? "early" : null;
      read.day = read.wrongDay ? null : day;
    } else return word !== "" && word.toLowerCase() !== "x"; // the "x" of "3 x LOB-005"
    return false;
  });
  // "3 HOB 247": a number alone before the code is a quantity.
  if (words.length > 1 && /^[1-9]\d{0,2}$/.test(words[0]!) && read.quantity === null) read.quantity = Number(words.shift());
  const code = words.shift();
  if (code === undefined) return read;

  read.rest = words.filter((word) => {
    const key = word.toLowerCase();
    const [lang, condition, finish, edition] = [LANGUAGES.get(key), CONDITIONS.get(key), FINISHES.get(key), EDITIONS.get(key)];
    if (lang) read.lang = lang;
    else if (condition) read.condition = condition;
    else if (finish) read.finish = finish;
    else if (edition) read.edition = edition;
    else return !NOISE.has(key);
    return false;
  });
  const [, set, inside] = /^([^-]+)-(.*)$/.exec(code) ?? [null, code, ""];
  // A number with its total, "199/165", is a whole code by itself.
  const next = !inside && !set!.includes("/") && /\d/.test(read.rest[0] ?? "") ? read.rest.shift()! : null;
  read.code = { set: set!.toUpperCase(), number: (inside || next)?.toUpperCase() ?? null };
  return read;
}

/** "RA05-057 super" keeps one of the rarities printed with that code. `unknown` are the words that are in none of them. */
export function withRarity<Card extends { rarity: { name: string } | null }>(cards: readonly Card[], words: readonly string[]): { cards: Card[]; unknown: string[] } {
  let kept = [...cards];
  const unknown = words.filter((word) => {
    const fitting = word.length > 2 ? kept.filter(({ rarity }) => rarity?.name.toLowerCase().includes(word.toLowerCase())) : [];
    if (fitting.length > 0) kept = fitting;
    return fitting.length === 0;
  });
  return { cards: kept, unknown };
}

/** The version that the line asks, the first one when it asks nothing, null when the catalogue does not have it. "Foil" and "holo" are the same thing for who writes, when only one of them exists. */
export function versionFor<Version extends { finish: string; edition: string }>(versions: readonly Version[], { finish, edition }: Pick<QuickLine, "finish" | "edition">): Version | null {
  const fitting = versions.filter((version) => !edition || version.edition === edition);
  const twin = finish === "foil" ? "holo" : finish === "holo" ? "foil" : null;
  return fitting.find((version) => !finish || version.finish === finish) ?? fitting.find((version) => version.finish === twin) ?? null;
}

const TWO_LETTERS: Words<Lang> = new Map(Object.entries({ it: "it", en: "en", fr: "fr", de: "de", sp: "es", pt: "pt", jp: "ja", kr: "ko" } as const));
const ONE_LETTER: Words<Lang> = new Map(Object.entries({ i: "it", e: "en", f: "fr", g: "de", s: "es", p: "pt" } as const));

/** What the letters of a Yu-Gi-Oh! number say: the language of the card, "IT005" or "I005", and after a language of two letters those of a deck or of a special card, "ENS10". */
export function lettersOf(number: string): { lang: Lang | null; rest: string } {
  const letters = /^[a-z]*/.exec(number.toLowerCase())![0];
  const two = TWO_LETTERS.get(letters.slice(0, 2));
  if (two) return { lang: two, rest: letters.slice(2) };
  const one = ONE_LETTER.get(letters);
  return one ? { lang: one, rest: "" } : { lang: null, rest: letters };
}
