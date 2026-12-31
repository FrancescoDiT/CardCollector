// From the bytes of a file to the values of its rows, without a database (WU-52, steps 2, 3, 5 and 7).
import { describe, expect, test } from "vitest";
import { MAX_COLUMNS, MAX_ROWS } from "@/contracts/imports.ts";
import { TEXTS, textsIn, type Language } from "@/i18n/texts.ts";
import { canFind, currencyOf, fieldsOf, fitted, isHeader } from "@/server/imports/columns.ts";
import { columnsOf, correctedReading, movedChoices, recognised, tableOf } from "@/server/imports/read.ts";
import { rowsOf, separatorOf, textOf, toLine, type FileRow } from "@/server/imports/text.ts";
import { monthFirstIn, rawOf, readValues, versionIn, wantedIn, type Defaults, type Raw } from "@/server/imports/values.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const cells = (text: string, separator: ";" | "," | "\t" = ";") => [...rowsOf(text, separator)].map((row) => row.cells);

describe("the bytes", () => {
  test("UTF-8, with and without its mark, the old encoding of Windows, and UTF-16 in both orders", () => {
    expect(textOf(bytes("Pokémon"))).toBe("Pokémon");
    expect(textOf(bytes("\uFEFFPokémon"))).toBe("Pokémon");
    expect(textOf(new Uint8Array([0x50, 0x6f, 0x6b, 0xe9, 0x6d, 0x6f, 0x6e, 0x20, 0x80]))).toBe("Pokémon €");
    const little = new Uint8Array(Buffer.from("\uFEFFPokémon;1", "utf16le"));
    expect(textOf(little)).toBe("Pokémon;1");
    expect(textOf(new Uint8Array(Buffer.from(little).swap16()))).toBe("Pokémon;1");
  });

  test("a zero anywhere is not a text, also at the end of a long file", () => {
    expect(textOf(bytes("PK\u0003\u0004\0\0"))).toBeNull();
    expect(textOf(bytes(`${"MRD-127;1\n".repeat(100_000)}\0`))).toBeNull();
  });
});

describe("the rows", () => {
  test("quotes, doubled quotes, breaks inside a cell, the three ends of a line, empty lines, and the line where each row starts", () => {
    const text = 'code;note\r\n"A ""B""; C";"one\r\ntwo"\n\n ; \rMRD-127; "x" \nlast;';
    expect([...rowsOf(text, ";")]).toEqual<FileRow[]>([
      { line: 1, cells: ["code", "note"] }, { line: 2, cells: ['A "B"; C', "one\r\ntwo"] }, { line: 6, cells: ["MRD-127", "x"] }, { line: 7, cells: ["last", ""] },
    ]);
  });

  test("a quote in the middle, or one that nobody closes, is a sign like the others", () => {
    expect(cells('5" disc;1\n"open;2\nMRD-127;3')).toEqual([['5" disc', "1"], ['"open', "2"], ["MRD-127", "3"]]);
  });

  test("the separator is the one with the most columns in the first line", () => {
    expect([separatorOf("a;b;c\n1,2,3,4"), separatorOf("a,b"), separatorOf("a\tb\tc,d"), separatorOf("one word"), separatorOf('"a;b",c')]).toEqual([";", ",", "\t", ";", ","]);
  });

  test("the first line that only says the separator is not a row, with and without quotes", () => {
    for (const hint of ['"sep=,"', "sep=,"]) {
      const text = `${hint}\r\nCard Name,Quantity\r\nIsland,2`;
      expect(separatorOf(text)).toBe(",");
      expect([...rowsOf(text, ",")]).toEqual<FileRow[]>([{ line: 2, cells: ["Card Name", "Quantity"] }, { line: 3, cells: ["Island", "2"] }]);
    }
  });

  test("a line that is written comes back the same", () => {
    const row = ['A "B"', "x;y", "1,50", "two\nlines", "", "=1"];
    for (const separator of [";", ",", "\t"] as const) expect(cells(toLine(row, separator), separator)).toEqual([row]);
  });

  test("too many rows and too many columns, and the last ones that are not", () => {
    const table = (text: string) => tableOf(text, { separator: ";", header: true });
    const rows = (n: number) => `code\n${"MRD-127\n".repeat(n)}`;
    expect(table(rows(MAX_ROWS))).toMatchObject({ columns: 1 });
    expect(table(rows(MAX_ROWS + 1))).toEqual({ refused: "tooManyRows", limit: MAX_ROWS });
    const wide = (n: number) => `code\n${Array(n).fill("x").join(";")}`;
    expect(table(wide(MAX_COLUMNS))).toMatchObject({ columns: MAX_COLUMNS });
    expect(table(wide(MAX_COLUMNS + 1))).toEqual({ refused: "tooManyColumns", limit: MAX_COLUMNS });
  });

  test("a file made to be heavy costs little", () => {
    const start = process.threadCpuUsage(); // the work, and not the time that passes: other tests can have the processor meanwhile
    for (const text of ['"'.repeat(5_000_000), ";".repeat(5_000_000), '";'.repeat(2_500_000), `${'x"'.repeat(2_500_000)}`, " ".repeat(5_000_000), "\n".repeat(5_000_000)]) {
      const reading = recognised(text);
      tableOf(text, reading);
      columnsOf(text, reading);
    }
    expect(process.threadCpuUsage(start).user / 1000).toBeLessThan(5_000 * Number(process.env.SLOWER || 1));
  });
});

describe("the columns", () => {
  test.each(["en", "it"] as Language[])("the titles of the export in %s", (language) => {
    const t = textsIn(language, "exportFile.columns");
    const names = Object.keys(TEXTS.en.exportFile.columns) as (keyof typeof TEXTS.en.exportFile.columns)[];
    for (const currency of ["EUR", "USD"]) {
      const titles = names.map((name) => t(name, { currency }));
      expect(isHeader(titles)).toBe(true);
      expect(Object.fromEntries(fieldsOf(titles).map((field, i) => [names[i], field]))).toEqual({
        game: "game", setCode: "set", set: "setName", number: "number", name: "name", nameIt: null, rarity: "rarity", finish: "finish", edition: "edition", detail: "detail",
        language: "language", condition: "condition", quantity: "quantity", free: null, price: null, paid: "price", added: "date", collections: null, place: null, placeNote: null,
      });
      expect(currencyOf(t("paid", { currency }))).toBe(currency);
    }
  });

  test("the price of today is never the price paid, also when it is the only one", () => {
    expect(fieldsOf(["Price in EUR", "Prezzo in USD"])).toEqual([null, null]);
    expect(fieldsOf(["Price", "Price paid"])).toEqual([null, "price"]);
    expect([currencyOf("Prezzo (€)"), currencyOf("Cost $"), currencyOf("Price")]).toEqual(["EUR", "USD", null]);
  });

  test("a card is not a line of titles", () => {
    expect([isHeader(["MRD-127", "2"]), isHeader(["Codice", "Copie"]), isHeader(["Code"]), isHeader(["Set", "2", "NM"]), isHeader([])]).toEqual([false, true, true, false, false]);
  });

  test("one field for each column, and each field in one column only", () => {
    expect(fitted(["code", "name", "code"], 4)).toEqual(["code", "name", null, null]);
    expect(fitted(["code", "name", "code"], 1)).toEqual(["code"]);
    expect([canFind(["set", "rarity"]), canFind([null, "number"])]).toEqual([false, true]);
  });

  test("the first three values that are not empty, cut", () => {
    const text = `code;name;note\nA\nB;;${"x".repeat(150)}\nC\nD;;y`;
    expect(columnsOf(text, recognised(text))).toEqual([
      { title: "code", field: "code", values: ["A", "B", "C"] }, { title: "name", field: "name", values: [] }, { title: "note", field: null, values: ["x".repeat(100), "y"] },
    ]);
    expect(columnsOf("MRD-127;2", { separator: ";", header: false, fields: ["code", null] })).toEqual([{ title: null, field: "code", values: ["MRD-127"] }, { title: null, field: null, values: ["2"] }]);
  });
});

describe("the values", () => {
  const usual: Defaults = { lang: "it", condition: "NM", day: "2026-12-01", kind: "pack", currency: "EUR", monthFirst: false, today: "2026-12-25" };
  const read = (raw: Raw, rest: Partial<Defaults> = {}) => {
    const { wanted: _, ...values } = readValues(raw, { ...usual, ...rest });
    return values;
  };

  test("what the file does not say", () => {
    expect(read({})).toEqual({ quantity: 1, lang: null, condition: "NM", paid: null, day: "2026-12-01", kind: "pack", problems: [] });
  });

  test.each<[Raw, object]>([
    [{ quantity: "3" }, { quantity: 3 }], [{ quantity: "x4" }, { quantity: 4 }], [{ quantity: "2,00" }, { quantity: 2 }], [{ quantity: "9999" }, { quantity: 9999 }],
    [{ language: "Italiano" }, { lang: "it" }], [{ language: "JP" }, { lang: "ja" }], [{ language: "German" }, { lang: "de" }],
    [{ condition: "near mint" }, { condition: "NM" }], [{ condition: "ex" }, { condition: "EX" }],
    [{ date: "24/12/2026" }, { day: "2026-12-24" }], [{ date: "2026-1-5 10:30" }, { day: "2026-01-05" }], [{ date: "03.04.2025" }, { day: "2025-04-03" }],
    [{ kind: "Regalo" }, { kind: "gift" }], [{ kind: "trade" }, { kind: "trade" }],
    [{ price: "1.234,50 €" }, { paid: { amount: "1234.50", currency: "EUR" }, kind: "purchase" }], [{ price: "$ 3.5" }, { paid: { amount: "3.50", currency: "USD" }, kind: "purchase" }],
    [{ price: "10" }, { paid: { amount: "10.00", currency: "EUR" }, kind: "purchase" }], [{ price: "10", kind: "gift" }, { paid: null, kind: "gift" }],
  ])("%j", (raw, values) => expect(read(raw)).toEqual({ ...read({}), ...values }));

  test.each<[Raw, string, string]>([
    [{ quantity: "many" }, "quantity", "quantity"], [{ quantity: "0" }, "quantity", "quantity"], [{ quantity: "-1" }, "quantity", "quantity"], [{ quantity: "10000" }, "quantity", "quantity"],
    [{ language: "Elvish" }, "language", "language"], [{ condition: "shiny" }, "condition", "condition"], [{ price: "cheap" }, "price", "price"], [{ price: "£3" }, "price", "price"],
    [{ date: "30/02/2026" }, "date", "date"], [{ date: "1/1/1970" }, "date", "date"], [{ date: "yesterday" }, "date", "date"], [{ date: "26/12/2026" }, "date", "future"],
    [{ kind: "stolen" }, "kind", "kind"], [{ kind: "sale" }, "kind", "out"], [{ finish: "sparkling" }, "finish", "version"], [{ edition: "second" }, "edition", "version"],
  ])("%j is a problem, and the field keeps the usual value", (raw, field, problem) => expect(read(raw)).toEqual({ ...read({}), problems: [{ field, problem }] }));

  test("the month comes first only when a date can be read in no other way", () => {
    expect([monthFirstIn(["03/04/2025"]), monthFirstIn(["03/04/2025", "12/25/2025"]), monthFirstIn(["12/25/2025", "25/12/2025"]), monthFirstIn(["2025-12-25"])]).toEqual([null, true, false, null]);
    expect(read({ date: "03/04/2025" }, { monthFirst: true })).toMatchObject({ day: "2025-03-04" });
  });

  test("the quote mark of the export goes away, and the others stay", () => {
    expect(rawOf(["'=1+1", "'-3", "'Twas", "x"], ["name", "code", "detail", null])).toEqual({ name: "=1+1", code: "-3", detail: "'Twas" });
    expect(rawOf(["x".repeat(300), " "], ["name", "code"])).toEqual({ name: "x".repeat(200) });
  });

  test("the version, in the words of the app in both languages and in the ones of the source", () => {
    const one = (variantId: string, finish: string, edition = "none", detail = "", size = "standard") => ({ variantId, finish, edition, detail, size }) as Parameters<typeof versionIn>[0][number];
    const cards = [one("1", "normal"), one("2", "reverse"), one("3", "reverse", "none", "pokeball"), one("4", "holo", "none", "staff|cosmos"), one("5", "holo", "none", "", "jumbo")];
    const wanted = (raw: Raw) => {
      const found = versionIn(cards, wantedIn(raw).wanted);
      return typeof found === "string" ? found : found.variantId;
    };
    const { stamp } = TEXTS.it.common;
    expect([wanted({}), wanted({ finish: "Reverse" }), wanted({ detail: stamp.pokeball }), wanted({ detail: "Poke Ball" }), wanted({ detail: "Staff Cosmos" }), wanted({ detail: "Jumbo" })]).toEqual(["1", "2", "3", "3", "4", "5"]);
    expect([wanted({ finish: "etched" }), wanted({ detail: "winner" }), wanted({ finish: "yes" }), wanted({ finish: "no" })]).toEqual(["finish", "detail", "4", "1"]);
    const first = [one("1", "normal", "first"), one("2", "normal", "unlimited")];
    expect([wantedIn({ finish: "1st Edition" }).wanted.edition, versionIn(first, wantedIn({ edition: "limited" }).wanted)]).toEqual(["first", "edition"]);
  });
});

describe("after a correction of the text", () => {
  const rows = (text: string) => [...rowsOf(text, ";")];
  const moved = (before: string, choices: [number, string][], now: string) => [...movedChoices(rows(before), new Map(choices), rows(now))];

  test("a choice follows the text of its row", () => {
    const before = "A;1\nB;1\nC;x\nC;y";
    expect(moved(before, [[2, "b"], [3, "x"], [4, "y"]], "B;1\nC;x\nC;y")).toEqual([[1, "b"], [2, "x"], [3, "y"]]);
    expect(moved(before, [[2, "b"], [3, "x"], [4, "y"]], "A;1\nB;2\nC;y")).toEqual([[3, "y"]]);
  });

  test("equal rows keep their order, and are asked again when nobody can say which one went away", () => {
    const before = "C;1\nC;1\nC;1";
    expect(moved(before, [[1, "x"], [2, "y"]], "A;1\nC;1\nC;1\nC;1")).toEqual([[2, "x"], [3, "y"]]);
    expect(moved(before, [[1, "x"], [2, "y"]], "C;1\nC;1")).toEqual([]);
    expect(moved(before, [[1, "x"], [2, "x"]], "C;1\nC;1")).toEqual([]);
    expect(moved(before, [[1, "x"], [2, "x"], [3, "x"]], "C;1\nC;1")).toEqual([[1, "x"], [2, "x"]]);
  });

  test("the columns stay with the same first line, or without titles both before and after", () => {
    const old = { separator: ",", header: true, fields: ["name", null] } as const;
    const kept = { ...old, fields: [...old.fields] };
    expect(correctedReading(kept, "Card,Copies\nX,1", "Card,Copies\nY,2")).toBe(kept);
    expect(correctedReading(kept, "Card,Copies\nX,1", "Card,Qty\nX,1")).toEqual({ separator: ",", header: true, fields: ["name", "quantity"] });
    const plain = { ...kept, header: false };
    expect(correctedReading(plain, "X,1\nY,1", "Z,1\nY,1")).toBe(plain);
    expect(correctedReading(plain, "X,1\nY,1", "Code;Copies\nX;1")).toEqual({ separator: ";", header: true, fields: ["code", "quantity"] });
  });
});
