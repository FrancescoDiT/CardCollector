// From the bytes of a file to its lines and cells, and back (WU-52, step 2).
import "server-only";
import type { z } from "zod";
import { MAX_COLUMNS, type ImportSeparator } from "@/contracts/imports.ts";

export type Separator = z.output<typeof ImportSeparator>;
/** One row of the file: the line where it starts, from 1, and its cells without spaces at the two ends. */
export type FileRow = { line: number; cells: string[] };

// ---------- the bytes ----------

/** Excel saves a CSV in the old encoding of Windows, or in UTF-16 with a mark at the start. */
function decoded(bytes: Uint8Array): string {
  const [first, second] = bytes;
  if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Null when it is not a text: a file of Excel has zeros inside, and PostgreSQL refuses them. */
export function textOf(bytes: Uint8Array): string | null {
  const text = decoded(bytes);
  return text.includes("\0") ? null : text;
}

// ---------- the cells ----------

const BREAKS = /\r\n?|\n/g;
/** What Excel and other programs write in the first line, `sep=,` or `"sep=,"`: it is not a row of the list. */
const HINT = /^sep=[;,\t]?$/i;

/**
 * Reads quotes, doubled quotes, line breaks inside quotes and the three kinds of end of line. Empty lines are left out. It reads as much as it is asked for,
 * and a row stops one cell after `MAX_COLUMNS`, so a file made to be heavy costs little.
 */
export function* rowsOf(text: string, separator: Separator): Generator<FileRow, void> {
  const end = new RegExp(`[${separator}\\r\\n]`, "g");
  const quote = / *"/y;
  let at = 0;
  for (let line = 1; at < text.length; line++) {
    const row: FileRow = { line, cells: [] };
    for (;;) {
      let cell = "";
      quote.lastIndex = at;
      if (quote.test(text)) {
        const start = quote.lastIndex;
        let close = text.indexOf('"', start);
        while (close >= 0 && text[close + 1] === '"') close = text.indexOf('"', close + 2);
        // A quote that never closes is a sign like the others: otherwise the rest of the file would be one cell
        if (close >= 0) {
          cell = text.slice(start, close).replaceAll('""', '"');
          line += cell.match(BREAKS)?.length ?? 0;
          at = close + 1;
        }
      }
      end.lastIndex = at;
      const next = end.exec(text)?.index ?? text.length;
      row.cells.push((cell + text.slice(at, next)).trim());
      at = next + 1;
      if (text[next] !== separator) {
        if (text[next] === "\r" && text[at] === "\n") at++;
        break;
      }
      if (row.cells.length > MAX_COLUMNS) return yield row;
    }
    if (row.cells.some((cell) => cell !== "") && !(row.line === 1 && HINT.test(row.cells.join("")))) yield row;
  }
}

/** In the order that wins when more of them give the same columns: "3,50" has a comma also in a file with semicolons. */
const SEPARATORS: Separator[] = [";", "\t", ","];

/** The one that gives the most columns in the first line. */
export function separatorOf(text: string): Separator {
  const columns = SEPARATORS.map((separator) => rowsOf(text, separator).next().value?.cells.length ?? 0);
  return SEPARATORS[columns.indexOf(Math.max(...columns))]!;
}

/** One line of a file, with quotes where they are needed. Also a semicolon or a comma that is not the separator gets them, for the programs that guess it. */
export const toLine = (cells: readonly string[], separator: Separator) =>
  cells.map((cell) => (/[",;\t\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(separator) + "\r\n";

/** For the database and for a contract: a cut can leave half of a sign, which PostgreSQL refuses. */
export const cut = (text: string, most: number) => text.slice(0, most).toWellFormed();
