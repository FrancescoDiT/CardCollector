// From a line of the quick entry to what the page does with it, with the cards that the server answers. How a line is read is in test/lib/quick-entry.test.ts.
import { expect, test } from "vitest";
import { judge, languageOfCode } from "@/features/copies/judge-line.ts";
import type { Scope } from "@/lib/game.ts";
import { readLine } from "@/lib/quick-entry.ts";
import * as catalogue from "@/server/catalogue/catalogue.ts";
import { done, mario } from "./help.ts";

async function said(text: string, game: Scope = null) {
  const line = readLine(text, mario.today);
  const verdict = judge(line, line.code ? done(await catalogue.byCode(mario, line.code)).data : { knownSet: false, cards: [] }, game);
  if (verdict.kind === "add") return [verdict.card.code, verdict.card.rarity?.name ?? null, verdict.version.finish, verdict.version.edition].filter((word) => word !== "none" && word !== "normal").join(" ");
  if (verdict.kind === "choose") return `${verdict.why} ${verdict.cards.length}`;
  return verdict.why === "unknownWords" ? `${verdict.why} ${verdict.words.join(" ")}` : verdict.why;
}

test.each([
  // one card, with the version that the line asks or the first one
  ["LOB-005 x3 it nm", "LOB-005 Ultra Rare first"],
  ["lob 005 unlimited", "LOB-005 Ultra Rare unlimited"],
  ["LDD-I005", "LOB-005 Ultra Rare first"],
  ["MEW 199 en 14/02/2025", "MEW 199/165 Special illustration rare holo"],
  ["MEW 199/165 foil", "MEW 199/165 Special illustration rare holo"],
  ["BS 4 shadowless", "unknownWords shadowless"],
  ["BS 4 1a", "BS 4/102 Rare holo first"],
  ["DAA020", "DAA 20/189 Holo Rare VMAX holo"],
  ["3 BS 88", "BS 88/102 Uncommon unlimited"],
  ["RA05-057 super", "RA05-EN057 Super Rare first"],
  ["RA05-057 platinum secret x2", "RA05-EN057 Platinum Secret Rare first"],
  // the person chooses
  ["RA05-EN057", "manyRarities 7"],
  ["RA05-EN057 secret", "manyRarities 3"],
  ["BLCR-EN101", "manyRarities 2"],
  ["BLCR-EN015", "manyCards 2"],
  // wrong
  ["", "noNumber"],
  ["x3", "noNumber"],
  ["MEW", "noNumber"],
  ["ZZZ-001", "unknownSet"],
  ["LOB-999", "unknownNumber"],
  ["LOB-005 31/02/2025", "wrongDay"],
  ["LOB-005 01/01/2999", "futureDay"],
  ["LOB-005 14/02/1985", "early"],
  ["LOB-005 banana", "unknownWords banana"],
  ["RA05-057 super banana", "unknownWords banana"],
  ["LOB-005 etched", "noVersion"],
])("%s", async (line, expected) => expect(await said(line)).toBe(expected));

test("a card of another game is added only after a press, and one of the chosen game wins", async () => {
  expect(await said("LOB-005", "yugioh")).toBe("LOB-005 Ultra Rare first");
  expect(await said("LOB-005", "magic")).toBe("otherGame 1");
  expect(await said("MRD 5", "magic")).toMatch(/^MRD 5/);
  const line = readLine("LOB-005", mario.today);
  const cards = done(await catalogue.byCode(mario, line.code!)).data;
  expect(judge(line, cards, "magic", cards.cards[0])).toMatchObject({ kind: "add" });
});

test("a code of Yu-Gi-Oh! says its language, and the card has the default one without it", () => {
  const says = (text: string, game: "yugioh" | "pokemon") => languageOfCode(readLine(text, mario.today), { game });
  expect(["LDD-I005", "LOB-EN005", "LOB-005"].map((text) => says(text, "yugioh"))).toEqual(["it", "en", null]);
  expect(says("LOR E05", "pokemon")).toBeNull();
});
