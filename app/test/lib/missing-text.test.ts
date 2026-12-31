import { expect, test } from "vitest";
import type { OutputOf } from "@/contracts/core.ts";
import type { missing as missingChosen } from "@/contracts/custom-sets.ts";
import type { missing } from "@/contracts/sets.ts";
import { chosenText, missingText } from "@/features/sets/missing-text.ts";

const version = { variantId: "1", finish: "holo", edition: "first", detail: "", size: "standard" };
const answer = {
  cards: [
    { number: "4/102", name: { text: "Charizard", lang: "it" }, rarity: "Rare", version, lowest: "1200.50" },
    { number: "44/102", name: { text: "Bulbasaur", lang: "en" }, rarity: null, version, lowest: null },
  ],
} as unknown as OutputOf<typeof missing>;
const lines = (more: Partial<Parameters<typeof missingText>[1]>) => missingText(answer, { set: "Set Base (BS)", byVersion: false, withPrices: false, language: "it", currency: "EUR", ...more }).split("\n");

test("the message has the set, then one line with number and name for each card", () => {
  expect(lines({})).toEqual(["Set Base (BS): 2 carte mancanti", "4/102 Charizard", "44/102 Bulbasaur"]);
});

test("the price is the one of the cheapest version, and a card without one says so", () => {
  expect(lines({ withPrices: true, language: "en", currency: "USD" })).toEqual(["Set Base (BS): 2 cards missing", "4/102 Charizard, from $1,200.50", "44/102 Bulbasaur, no price"]);
});

test("when every version counts, a line says which one, and its price is the one of that version", () => {
  expect(lines({ byVersion: true, withPrices: true, language: "en" }).slice(1)).toEqual(["4/102 Charizard, Rare, Holo · 1st Edition, €1,200.50", "44/102 Bulbasaur, Holo · 1st Edition, no price"]);
});

test("the cards of a custom set come from many expansions, so each line names its own", () => {
  const cards = [{ code: "MEW 151/165", name: { text: "Mew ex", lang: "en" }, setName: { text: "151", lang: "en" }, rarity: "Double Rare", lowest: "3.00" }];
  const text = chosenText({ cards } as unknown as OutputOf<typeof missingChosen>, { set: "Blue list", withPrices: true, language: "en", currency: "EUR" });
  expect(text.split("\n")).toEqual(["Blue list: 1 card missing", "MEW 151/165 Mew ex, 151, Double Rare, from €3.00"]);
});
