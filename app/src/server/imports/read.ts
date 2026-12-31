// From the text of a file to the rows of a draft: its columns, the values of each row and their cards (WU-52, steps 2 to 5 and 7).
import "server-only";
import type { z } from "zod";
import { MAX_COLUMNS, MAX_ROWS, MAX_CARDS_TO_CHOOSE, type ImportColumn, type ImportState } from "@/contracts/imports.ts";
import type { Version } from "@/contracts/cards-in-common.ts";
import type { Viewer } from "../session.ts";
import { canFind, currencyOf, fieldsOf, fitted, isHeader, type Fields } from "./columns.ts";
import { findCards, type Found } from "./match.ts";
import { cut, rowsOf, separatorOf, type FileRow, type Separator } from "./text.ts";
import { monthFirstIn, rawOf, readValues, versionIn, wantedIn, type Defaults, type Problem, type Raw, type Values } from "./values.ts";

/** How the text is cut in columns, and what each one is. */
export type Reading = { separator: Separator; header: boolean; fields: Fields };

// ---------- the table ----------

export const firstLine = (text: string, separator: Separator): string[] => rowsOf(text, separator).next().value?.cells ?? [];
/** What a new file says of itself. Without the names of the columns the person says what they are. */
export function recognised(text: string, separator = separatorOf(text)): Reading {
  const first = firstLine(text, separator);
  const header = isHeader(first);
  return { separator, header, fields: header ? fieldsOf(first) : [] };
}

type Table = { rows: FileRow[]; columns: number };
/** The rows without the names of the columns. It stops at the first one that is too much. */
export function tableOf(text: string, { separator, header }: Pick<Reading, "separator" | "header">): Table | { refused: "tooManyRows" | "tooManyColumns"; limit: number } {
  const rows: FileRow[] = [];
  let columns = 0;
  let first = header;
  for (const row of rowsOf(text, separator)) {
    columns = Math.max(columns, row.cells.length);
    if (columns > MAX_COLUMNS) return { refused: "tooManyColumns", limit: MAX_COLUMNS };
    if (!first) rows.push(row);
    first = false;
    if (rows.length > MAX_ROWS) return { refused: "tooManyRows", limit: MAX_ROWS };
  }
  return { rows, columns };
}

const MOST_LETTERS = 100;
const EXAMPLES = 3;
/** The columns for the screen: title, field, and the first values that are not empty. */
export function columnsOf(text: string, { separator, header, fields }: Reading): z.input<typeof ImportColumn>[] {
  const titles = header ? firstLine(text, separator) : null;
  const columns = fields.map((field, i) => ({ title: titles && cut(titles[i] ?? "", MOST_LETTERS), field, values: [] as string[] }));
  let missing = columns.length;
  let first = header;
  for (const { cells } of rowsOf(text, separator)) {
    if (missing === 0) break;
    if (!first) {
      for (const [i, { values }] of columns.entries()) {
        if (!cells[i] || values.length === EXAMPLES) continue;
        values.push(cut(cells[i], MOST_LETTERS));
        if (values.length === EXAMPLES) missing--;
      }
    }
    first = false;
  }
  return columns;
}

// ---------- the rows ----------

/** A row of `portfolio.import_draft_row`, by the names of its columns. */
export type DraftRow = {
  line: number;
  state: z.input<typeof ImportState>;
  raw: Raw;
  problems: Problem[];
  doubt: Found["doubt"];
  found_by: Found["foundBy"];
  /** Only with a doubt: the cards that the person can choose. */
  candidates: string[];
  fitting: number;
  printing_id: string | null;
  variant_id: string | null;
  lang_code: string;
  condition_code: string;
  quantity: number;
  unit_price: string | null;
  currency: string | null;
  occurred_on: string;
  kind: Values["kind"];
};

/** What the card of a row changes in it: its version, and with it the problems and the state. `versions` are the ones of the card, null as long as the person has to choose it. */
export function withCard(versions: readonly z.output<typeof Version>[] | null, wanted: Values["wanted"], others: Problem[]): Pick<DraftRow, "variant_id" | "problems" | "state"> {
  const version = versions && versionIn(versions, wanted);
  const problems: Problem[] = typeof version === "string" ? [...others, { field: version, problem: "variant" }] : others;
  return { variant_id: typeof version === "string" ? null : (version?.variantId ?? null), problems, state: problems.length > 0 ? "bad" : version ? "ready" : "choose" };
}
/** The same for a row that is saved, once the person has chosen. */
export const withChoice = (versions: readonly z.output<typeof Version>[] | null, raw: Raw, problems: Problem[]) =>
  withCard(versions, wantedIn(raw).wanted, problems.filter(({ problem }) => problem !== "variant"));

function draftRow(line: number, raw: Raw, { cards, doubt, foundBy, lang }: Found, chosen: string | undefined, defaults: Defaults): DraftRow {
  const values = readValues(raw, defaults);
  const offered = doubt === null ? [] : cards.slice(0, MAX_CARDS_TO_CHOOSE);
  const card = doubt === null ? cards[0] : offered.find(({ id }) => id === chosen);
  return {
    line, raw, doubt, found_by: foundBy, candidates: offered.map(({ id }) => id), fitting: doubt === null ? 0 : cards.length, printing_id: card?.id ?? null,
    ...withCard(card?.versions ?? null, values.wanted, values.problems), ...(cards.length === 0 && { state: "missing" }),
    lang_code: values.lang ?? lang ?? defaults.lang, condition_code: values.condition, quantity: values.quantity,
    unit_price: values.paid?.amount ?? null, currency: values.paid?.currency ?? null, occurred_on: values.day, kind: values.kind,
  };
}

/** What the draft uses where the file says nothing. */
export type Usual = Pick<Defaults, "day" | "kind" | "currency"> & {
  /** The order of day and month that the dates have shown until now, null when they never did. */
  monthFirst: boolean | null;
};
/** The card that the person has already chosen for a row, by its line. */
export type Choices = ReadonlyMap<number, string>;

/** All the rows with their cards. Without a column that can find a card there are none. */
export async function rowsFrom({ settings, today }: Viewer, content: string, reading: Reading, { rows }: Table, usual: Usual, choices: Choices = new Map()) {
  const raws = rows.map(({ cells }) => rawOf(cells, reading.fields));
  const monthFirst = monthFirstIn(raws.flatMap(({ date }) => date ?? [])) ?? usual.monthFirst;
  if (!canFind(reading.fields)) return { rows: [], monthFirst };
  const price = reading.header ? firstLine(content, reading.separator)[reading.fields.indexOf("price")] : undefined;
  const defaults: Defaults = {
    ...usual, today, monthFirst: monthFirst ?? false, lang: settings.defaultCardLang, condition: settings.defaultCondition, currency: currencyOf(price ?? "") ?? usual.currency,
  };
  const found = await findCards(raws);
  return { rows: rows.map(({ line }, i) => draftRow(line, raws[i]!, found[i]!, choices.get(line), defaults)), monthFirst };
}

// ---------- after a correction ----------

/** How to read a text that was corrected. The columns stay when the first line is the same, or is a card both before and after. */
export function correctedReading(old: Reading, before: string, now: string): Reading {
  const [was, is] = [before, now].map((text) => firstLine(text, old.separator));
  if (was!.length === is!.length && was!.every((cell, i) => cell === is![i])) return old;
  const found = recognised(now);
  return !old.header && !found.header ? old : found;
}

/** The saved order of day and month is of one column: another one starts again. */
export const orderFor = (old: Reading & { monthFirst: boolean | null }, now: Reading) =>
  old.separator === now.separator && old.fields.indexOf("date") === now.fields.indexOf("date") ? old.monthFirst : null;

/**
 * The choices after a correction of the text follow the text of their row, with all its cells, because a line taken away above moves all the numbers. Equal rows go
 * in their order. When there are fewer of them than before, and their choices were not all the same, nobody can say which one went away.
 */
export function movedChoices(before: FileRow[], choices: Choices, now: FileRow[]): Choices {
  const textOf = ({ cells }: FileRow) => JSON.stringify(cells);
  const old = Map.groupBy(before, textOf);
  return new Map([...Map.groupBy(now, textOf)].flatMap(([text, rows]) => {
    const chosen = (old.get(text) ?? []).map(({ line }) => choices.get(line));
    const unsure = rows.length < chosen.length && new Set(chosen).size > 1;
    return unsure ? [] : rows.flatMap(({ line }, i) => (chosen[i] === undefined ? [] : [[line, chosen[i]] as const]));
  }));
}

/** Gives the fields one place for each column of the table. There is always one, also in a text of only quotes. */
export const fittedTo = (reading: Reading, { columns }: Table): Reading => ({ ...reading, fields: fitted(reading.fields, Math.max(1, columns)) });
