// What each column of a file is, from the words of its first line in Italian and English (WU-52, step 3).
import "server-only";
import type { z } from "zod";
import { ImportField } from "@/contracts/imports.ts";
import type { Currency } from "@/contracts/values.ts";
import { letters } from "./words.ts";

export type Field = z.output<typeof ImportField>;
/** The field of each column, null when it is not used. A field belongs to one column only. */
export type Fields = (Field | null)[];

/** The titles without accents, spaces, capital letters and currency, the best first. The titles of our own export are here too (exports/csv.ts). */
const TITLES: Record<Field, readonly string[]> = {
  code: ["code", "codice", "printedcode", "cardcode", "codicecarta", "codicestampato"],
  name: ["name", "nome", "englishname", "nomeinglese", "italianname", "nomeitaliano", "card", "carta", "cardname", "nomecarta", "nomedellacarta"],
  set: ["setcode", "codiceespansione", "set", "espansione", "expansion", "setname", "nomeespansione"],
  // Only for a file that has one of the above already: the columns before take the others
  setName: ["setname", "nomeespansione", "set", "espansione", "expansion"],
  number: ["number", "numero", "no", "nr", "cardnumber", "collectornumber", "numerocarta"],
  game: ["game", "gioco", "tcg"],
  rarity: ["rarity", "rarita"],
  language: ["language", "lingua", "lang"],
  condition: ["condition", "condizione", "condizioni", "cond", "stato"],
  finish: ["finish", "finitura", "version", "versione", "variant", "variante", "printing", "foil"],
  edition: ["edition", "edizione", "firstedition", "primaedizione"],
  detail: ["detail", "dettaglio", "details", "dettagli", "stamp", "timbro", "pattern"],
  quantity: ["quantity", "quantita", "qty", "qta", "copies", "copie", "count", "pezzi"],
  price: ["pricepaid", "prezzopagato", "averagepaid", "pagatoinmedia", "paid", "pagato", "purchaseprice", "pricebought", "prezzoacquisto", "prezzodiacquisto", "cost", "costo", "price", "prezzo"],
  date: ["date", "data", "day", "giorno", "purchasedate", "datebought", "dataacquisto", "datadiacquisto", "dateadded", "addedon", "aggiuntail"],
  kind: ["kind", "tipo", "source", "provenienza", "origine", "how", "come"],
};

/** "Average paid in USD". */
const CURRENCIES: [RegExp, z.output<typeof Currency>][] = [[/(?:in)?(?:eur|euro)$/, "EUR"], [/(?:in)?(?:usd|dollars|dollari)$/, "USD"]];
/** The price of today in our own export: it is not what somebody paid. */
const PRICE_OF_TODAY = /^(?:price|prezzo)in(?:eur|usd)$/;

/** The title of a column as `TITLES` has it. */
function wordOf(title: string): string {
  const word = letters(title);
  if (PRICE_OF_TODAY.test(word)) return "";
  const [ending] = CURRENCIES.find(([ending]) => ending.test(word)) ?? [];
  return ending ? word.replace(ending, "") : word;
}

/** The currency that the title of the column of the prices says, with a sign or in words. */
export function currencyOf(title: string): z.output<typeof Currency> | null {
  if (/[€$]/.test(title)) return title.includes("€") ? "EUR" : "USD";
  return CURRENCIES.find(([ending]) => ending.test(letters(title)))?.[1] ?? null;
}

/** The fields of the columns with these titles. */
export function fieldsOf(titles: readonly string[]): Fields {
  const words = titles.map(wordOf);
  const fields: Fields = words.map(() => null);
  for (const field of ImportField.options) {
    const at = TITLES[field].map((title) => words.findIndex((word, i) => word === title && fields[i] === null)).find((i) => i >= 0);
    if (at !== undefined) fields[at] = field;
  }
  return fields;
}

/** Whether the first line has the names of the columns, and is not a card. */
export function isHeader(first: readonly string[]): boolean {
  const known = fieldsOf(first).filter((field) => field !== null).length;
  return known > 0 && known >= Math.min(2, first.length);
}

/** One field for each column of the file: a column more has none, and a field that is there twice stays in the first one. */
export const fitted = (fields: Fields, columns: number): Fields =>
  Array.from({ length: columns }, (_, i) => {
    const field = fields[i] ?? null;
    return fields.indexOf(field) === i ? field : null;
  });

/** Without one of these no card can be looked for. */
export const canFind = (fields: Fields) => fields.some((field) => field === "code" || field === "name" || field === "number");
