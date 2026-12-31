import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { expect, test } from "vitest";
import { TEXTS, textsIn } from "@/i18n/texts.ts";

type Tree = { readonly [key: string]: string | Tree };
const flat = (tree: Tree, path = ""): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]): [string, string][] => (typeof value === "string" ? [[path + key, value]] : flat(value, `${path}${key}.`)));

/** The values and the tags that a text needs, also inside its plurals. */
function needs(elements: MessageFormatElement[]): string[] {
  return elements.flatMap((element): string[] => {
    if (element.type === TYPE.literal || element.type === TYPE.pound) return [];
    if (element.type === TYPE.tag) return [`<${element.value}>`, ...needs(element.children)];
    const inside = element.type === TYPE.plural || element.type === TYPE.select ? Object.values(element.options).flatMap(({ value }) => needs(value)) : [];
    return [element.value, ...inside];
  });
}

test("the two languages have the same keys, and each text asks for the same values", () => {
  const wanted = (tree: Tree) => Object.fromEntries(flat(tree).map(([key, text]) => [key, [...new Set(needs(parse(text)))].sort()]));
  expect(wanted(TEXTS.it)).toEqual(wanted(TEXTS.en));
});

test("singular, plural and zero", () => {
  const [en, it] = [textsIn("en", "common"), textsIn("it", "common")];
  expect([0, 1, 2].map((n) => en("copies", { n }))).toEqual(["0 copies", "1 copy", "2 copies"]);
  expect([0, 1, 2].map((n) => it("copies", { n }))).toEqual(["0 copie", "1 copia", "2 copie"]);
  expect([0, 1, 8].map((days) => it("outIn", { days }))).toEqual(["Esce oggi", "Esce domani", "Esce tra 8 giorni"]);
});

test("a number has its separator from one thousand up in both languages, and a year has none", () => {
  const it = textsIn("it", "common");
  expect([3254, 12345].map((n) => it("copies", { n }))).toEqual(["3.254 copie", "12.345 copie"]);
  expect(textsIn("en", "common")("copies", { n: 3254 })).toBe("3,254 copies");
  expect(it("outSince", { date: "8 dicembre 2026" })).toContain("2026");
});

test("Italian changes the article before 8 and 11, and English changes nothing", () => {
  const it = textsIn("it", "common");
  expect(it("outSince", { date: "8 dicembre 2026" })).toBe("Uscita l'8 dicembre 2026");
  expect(it("range.since", { date: "11 marzo" })).toBe("dall'11 marzo");
  expect(it("range.since", { date: "18 marzo" })).toBe("dal 18 marzo");
  expect(it.rich("range.since", { date: "8 marzo" })).toBe("dall'8 marzo");
  expect(textsIn("en", "common")("range.since", { date: "8 March" })).toBe("since 8 March");
});
