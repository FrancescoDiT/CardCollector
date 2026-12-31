import { expect, test } from "vitest";
import { bareCode, plain, wordsOf } from "@/lib/words.ts";

test("capital letters, accents, apostrophes, dots, colons and a slash between two letters do not count", () => {
  expect(["Gorz l’Emissario dell'Oscurità", "I:P Masquerena", "S:P Little Knight", "D.D. Crow", "D/D/D Wave King Caesar", "Pokémon"].map(plain)).toEqual([
    "gorz lemissario delloscurita", "ip masquerena", "sp little knight", "dd crow", "ddd wave king caesar", "pokemon"]);
  expect(["199/165", "TG12/TG30", "Wear // Tear"].map(plain)).toEqual(["199/165", "tg12/tg30", "wear // tear"]);
});

test("the words of a query: a number stays with its total, a dash separates", () => {
  expect(wordsOf("  Blue-Eyes  white ")).toEqual(["blue", "eyes", "white"]);
  expect(["199 / 165", "TG06 / TG30", "tg06/ tg30", "MEW 199/165", "LOB-005"].map(wordsOf)).toEqual([["199/165"], ["tg06/tg30"], ["tg06/tg30"], ["mew", "199/165"], ["lob", "005"]]);
  expect(["-", " ", "'", "- -"].map(wordsOf)).toEqual([[], [], [], []]);
});

test("a code without separators and without its total", () => {
  expect(["LOB-005", "199/165", "7ed 35★", "LOR:TG TG01/TG30"].map(bareCode)).toEqual(["lob005", "199", "7ed35", "lortgtg01"]);
});
