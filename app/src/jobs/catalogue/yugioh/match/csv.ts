// The list that a person confirms in a spreadsheet, which can give it back with semicolons in the place of the commas.

const written = (value: string) => (/[",;\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

export const toCsv = (header: readonly string[], rows: readonly (readonly string[])[]) => [header, ...rows].map((row) => `${row.map(written).join(",")}\r\n`).join("");

/** The rows, each one by the names of the header. Empty lines are not rows, but `line` counts them as the spreadsheet does. */
export function fromCsv(file: string): { line: number; values: Record<string, string> }[] {
  const text = file.replace(/^\uFEFF/, "");
  const separator = /^[^\r\n]*;/.test(text) ? ";" : ",";
  const rows: string[][] = [[]];
  for (const [whole, quoted, plain = "", end] of text.matchAll(separator === ";" ? /(?:"((?:[^"]|"")*)"|([^;\r\n]*))(;|\r?\n|$)/g : /(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r?\n|$)/g)) {
    if (whole === "" && rows.at(-1)!.length === 0) break; // after the last line
    rows.at(-1)!.push((quoted?.replaceAll('""', '"') ?? plain).trim());
    if (end !== separator) rows.push([]);
  }
  const [header = [], ...others] = rows;
  return others.map((row, i) => ({ line: i + 2, values: Object.fromEntries(header.map((name, at) => [name, row[at] ?? ""])) })).filter(({ values }) => Object.values(values).some(Boolean));
}
