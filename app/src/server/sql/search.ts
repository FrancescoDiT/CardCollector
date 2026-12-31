// The words of a search as conditions of the database, written once: the same words find the same cards on every page (WU-43, step 1).
import "server-only";
import type { RawBuilder } from "kysely";
import { bareCode, plain, wordsOf } from "@/lib/words.ts";
import { sql } from "../db.ts";

/** A piece of the query around. */
type Sql = RawBuilder<unknown>;

/** The text of a word inside a pattern of LIKE. */
export const literal = (text: string) => text.replace(/[\\%_]/g, "\\$&");

const LETTERS_AND_NUMBER = /^([a-z0-9]*[a-z])0*([1-9][0-9]*[a-z]*)$/;
const NUMBER_AND_TOTAL = /^0*([1-9][0-9]*[a-z]*)(?:\/0*([1-9][0-9]*))?$/;

/** The total after the slash goes away when `words` does not have it: after a code, "mew199/165", and when it has letters, "tg06/tg30". */
const withoutTotal = (word: string) => word.replace(/^([a-z0-9]*[a-z][0-9]+[a-z]*|[0-9]+[a-z]*(?=\/[a-z]))\/[a-z]*[0-9]+$/, "$1");

/** One word in a text made like `words` of `catalog.printing_search`: codes and names, "\n", codes without separators between two "\r", "\f", the code of the expansion. */
function has(text: Sql, typed: string): Sql {
  const word = withoutTotal(typed);
  // A word of digits is not looked for in the totals, nor in the code of an expansion as 10E.
  const written = sql`${text} LIKE ${/^[0-9]+$/.test(word) ? `%${word}%\n%` : `%${literal(word)}%`}`;
  // The zeros in front of a number do not count: here the ones that were typed, below also those that only the source has.
  const number = NUMBER_AND_TOTAL.exec(word);
  if (number) {
    const bare = number[2] ? `${number[1]}/${number[2]}` : number[1]!;
    return bare === word ? written : sql`(${written} OR ${text} LIKE ${`%\r${bare}\r%`})`;
  }
  const code = LETTERS_AND_NUMBER.exec(word);
  if (!code) return written;
  const [, letters, digits] = code as unknown as [string, string, string];
  // The index needs three signs, and an expression on every line would take too long.
  if (letters.length + digits.length === 2) return sql`(${written} OR ${text} LIKE ${`%\r${letters}0${digits}\r%`})`;
  return sql`(${written} OR ${text} ~ ${`\r${letters}0*${digits}\r`})`;
}

type Where = {
  /** For a collection that completes an expansion, and for what can go in it: the code of that expansion, null when it has none. Its code and its name would find every card. */
  oneSet?: string | null;
  /** Another plain text where a word can be: the names of the expansion (`setWords`) in every other collection, `s.details` in the window of a custom set. */
  extra?: Sql;
};

/**
 * Every word of the query is in a row `s` of `catalog.printing_search`. Without a word it is always true: a list of owned cards hides nothing, and the
 * catalogue does not ask. The conditions are joined with AND, because LIKE ALL does not use the index.
 */
export function found(query: string, { oneSet, extra }: Where = {}): RawBuilder<boolean> {
  let words = wordsOf(query);
  if (oneSet && words.length > 1) {
    // The app writes "MEW 199/165" under the card, and typed like that it has to find it. Without a number it stays, because Mew is a name too.
    const others = words.filter((word) => word !== plain(oneSet));
    if (others.some((word) => /[0-9]/.test(word))) words = others;
  }
  if (words.length === 0) return sql`true`;
  const text = oneSet === undefined ? sql`s.words` : sql`split_part(s.words, ${"\f"}, 1)`;
  return sql`(${sql.join(words.map((word) => (extra ? sql`(${has(text, word)} OR ${extra} LIKE ${`%${literal(word)}%`})` : has(text, word))), sql` AND `)})`;
}

/** The same where there is no printing: every word is in the name of a collection, of a custom set or of a place, or in `setWords`. */
export const hasWords = (text: Sql, query: string): RawBuilder<boolean> => sql`(catalog.plain(${text}) LIKE ALL (${wordsOf(query).map((word) => `%${literal(word)}%`)}::text[]))`;

/** What a search knows of a row of `catalog.card_set`: code, names in every language, Italian code and series, whatever the language of the interface. */
export const setWords = (set: string) => sql<string>`concat_ws(' ', ${sql.ref(`${set}.code`)}, ${sql.ref(`${set}.name`)}, ${sql.ref(`${set}.series_name`)},
  (SELECT string_agg(concat_ws(' ', set_name.name, set_name.local_code), ' ') FROM catalog.card_set_i18n set_name WHERE set_name.set_id = ${sql.ref(`${set}.set_id`)}))`;

/** An expression for `words` that finds a whole code, without counting the zeros in front of its number and of its total. Null when the text has no digit. */
export function wholeCode(query: string): string | null {
  const words = wordsOf(query);
  const total = words.length === 1 ? /^0*([0-9]+)\/0*([0-9]+)$/.exec(words[0]!) : null;
  if (total) return `\r0*${total[1]}/0*${total[2]}\r`;
  const [last = "", ...before] = words.map(bareCode).reverse();
  const number = /^([a-z0-9]*[a-z])?0*([0-9]+)([a-z]*)$/.exec(last);
  const code = before.reverse().join("") + (number ? `${number[1] ?? ""}0*${number[2]}${number[3]}` : last);
  return number || /[0-9]/.test(code) ? `\r${code}\r` : null;
}
