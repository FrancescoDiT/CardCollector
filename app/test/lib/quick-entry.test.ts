import { expect, test } from "vitest";
import { lettersOf, readLine, versionFor, withRarity, type QuickLine } from "@/lib/quick-entry.ts";

const TODAY = "2026-12-24";
/** Only what the line says. */
const read = (line: string) => Object.fromEntries(Object.entries(readLine(line, TODAY)).filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0))) as Partial<QuickLine>;
const code = (set: string, number: string | null = null) => ({ set, number });

test.each<[string, Partial<QuickLine>]>([
  // the code
  ["LOB-005", { code: code("LOB", "005") }],
  ["lob-it005", { code: code("LOB", "IT005") }],
  ["LOB 005", { code: code("LOB", "005") }],
  ["MEW 199/165", { code: code("MEW", "199/165") }],
  ["LOR TG01/TG30", { code: code("LOR", "TG01/TG30") }],
  ["AOR 75a", { code: code("AOR", "75A") }],
  ["7ed 35★", { code: code("7ED", "35★") }],
  ["NECH ENS10", { code: code("NECH", "ENS10") }],
  ["plst KHM-380", { code: code("PLST", "KHM-380") }],
  ["SR03-ENTKN", { code: code("SR03", "ENTKN") }],
  ["DAA020", { code: code("DAA020") }],
  ["199/165 en", { code: code("199/165"), lang: "en" }],
  ["MEW", { code: code("MEW") }],
  ["LOB- 005", { code: code("LOB", "005") }],
  ["3", { code: code("3") }],
  ["", {}],
  // the first word is the code, whatever else it can mean
  ["EX 6/165 en", { code: code("EX", "6/165"), lang: "en" }],
  ["3 MT 5", { quantity: 3, code: code("MT", "5") }],
  ["PL 10 pl", { code: code("PL", "10"), condition: "PL" }],
  // the other words, in any order
  ["LOB-005 x3 it nm 14/02/2025", { code: code("LOB", "005"), quantity: 3, lang: "it", condition: "NM", day: "2025-02-14" }],
  ["14/02/2025 LOB-005", { code: code("LOB", "005"), day: "2025-02-14" }],
  ["2025-2-4 LOB-005", { code: code("LOB", "005"), day: "2025-02-04" }],
  ["3 LOB-005", { quantity: 3, code: code("LOB", "005") }],
  ["3 x LOB-005", { quantity: 3, code: code("LOB", "005") }],
  ["3x LOB-005 1st", { quantity: 3, code: code("LOB", "005"), edition: "first" }],
  ["LOB-005 x 3", { quantity: 3, code: code("LOB", "005") }],
  ["2 x 7ed 35★", { quantity: 2, code: code("7ED", "35★") }],
  ["HOB 247 foil x2", { quantity: 2, code: code("HOB", "247"), finish: "foil" }],
  ["BS 1a edizione 4", { code: code("BS", "4"), edition: "first" }],
  ["MEW it 199", { code: code("MEW", "199"), lang: "it" }],
  ["MEW 37 rev", { code: code("MEW", "37"), finish: "reverse" }],
  ["LOB-005 illimitata gd", { code: code("LOB", "005"), edition: "unlimited", condition: "GD" }],
  // what is left is a rarity, or a mistake
  ["RA05-057 super", { code: code("RA05", "057"), rest: ["super"] }],
  ["RA05-057 prismatic ultimate x2", { code: code("RA05", "057"), quantity: 2, rest: ["prismatic", "ultimate"] }],
  ["LOB-005 constructor", { code: code("LOB", "005"), rest: ["constructor"] }],
  // days that cannot be
  ["LOB-005 25/12/2026", { code: code("LOB", "005"), wrongDay: "future" }],
  ["LOB-005 24/12/2026", { code: code("LOB", "005"), day: "2026-12-24" }],
  ["LOB-005 31/02/2025", { code: code("LOB", "005"), wrongDay: "unknown" }],
  ["LOB-005 14/02/25", { code: code("LOB", "005"), wrongDay: "unknown" }],
  ["LOB-005 14/02/1985", { code: code("LOB", "005"), wrongDay: "early" }],
  ["x3", { quantity: 3 }],
])("%s", (line, expected) => expect(read(line)).toEqual(expected));

test("a rarity makes the list shorter, and never empty", () => {
  const cards = ["Super Rare", "Ultra Rare", "Secret Rare", "Platinum Secret Rare", null].map((name) => ({ rarity: name === null ? null : { name } }));
  const kept = (...words: string[]) => {
    const { cards: left, unknown } = withRarity(cards, words);
    return [left.map(({ rarity }) => rarity?.name), unknown];
  };
  expect(kept("super")).toEqual([["Super Rare"], []]);
  expect(kept("SECRET")).toEqual([["Secret Rare", "Platinum Secret Rare"], []]);
  expect(kept("platinum", "secret")).toEqual([["Platinum Secret Rare"], []]);
  expect(kept("ultra", "secret")).toEqual([["Ultra Rare"], ["secret"]]);
  expect(kept("ra", "banana")).toEqual([cards.map(({ rarity }) => rarity?.name), ["ra", "banana"]]);
});

test("the version that the line asks", () => {
  const versions = [{ finish: "normal", edition: "first" }, { finish: "normal", edition: "unlimited" }, { finish: "holo", edition: "unlimited" }];
  const ask = (finish: QuickLine["finish"], edition: QuickLine["edition"]) => versions.indexOf(versionFor(versions, { finish, edition })!);
  expect(ask(null, null)).toBe(0);
  expect(ask(null, "unlimited")).toBe(1);
  expect(ask("holo", null)).toBe(2);
  expect(ask("foil", null)).toBe(2);
  expect(ask("holo", "first")).toBe(-1);
  expect(ask("reverse", null)).toBe(-1);
  expect(ask(null, "limited")).toBe(-1);
  expect(versionFor([{ finish: "holo", edition: "none" }, { finish: "foil", edition: "none" }], { finish: "foil", edition: null })).toMatchObject({ finish: "foil" });
});

test("the letters of a Yu-Gi-Oh! number", () => {
  expect(["005", "IT005", "I005", "en005", "E005", "G5", "SP001", "JP001"].map((number) => lettersOf(number).lang)).toEqual([null, "it", "it", "en", "en", "de", "es", "ja"]);
  expect(["ENA01", "ENS10", "ENSE1", "A01", "ENTKN", "SE1"].map(lettersOf)).toEqual([
    { lang: "en", rest: "a" }, { lang: "en", rest: "s" }, { lang: "en", rest: "se" }, { lang: null, rest: "a" }, { lang: "en", rest: "tkn" }, { lang: null, rest: "se" }]);
});
