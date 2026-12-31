// Which versions a card has, from its answer alone (WU-07, steps 6, 7 and 9).
import { expect, test } from "vitest";
import type { SourceCard } from "@/jobs/catalogue/pokemon/tcgdex.ts";
import { keyOf, listedIn, toWrite, wordsOf, type SavedVersion } from "@/jobs/catalogue/pokemon/versions.ts";

type Element = Partial<NonNullable<SourceCard["variants_detailed"]>[number]>;
const card = (list: Element[] | undefined, rest: object = {}) =>
  ({ id: "x-1", localId: "1", name: "X", variants_detailed: list?.map((one) => ({ type: "normal", size: "standard", variantId: "v1", ...one })), ...rest }) as SourceCard;
const words = (list: Element[]) => listedIn(card(list)).versions.map(wordsOf);
const priced = (...names: string[]) => ({ pricing: { tcgplayer: { unit: "USD", updated: "", ...Object.fromEntries(names.map((name) => [name, {}])) } } });
const GENERATED = [{ variantId: "generated" }];

test("edition, stamps, pattern and size are in their column, and `unlimited` is never a detail", () => {
  expect(words([
    { type: "holo", subtype: "unlimited" }, { type: "holo", subtype: "shadowless", stamp: ["1st-edition"] }, { type: "holo", subtype: "1999-2000-copyright" },
    { stamp: ["worlds-2007", "staff"] }, { stamp: ["winner"], foil: "cosmos" }, { type: "reverse", foil: "cosmos" }, { size: "jumbo" }, {},
  ])).toEqual(["holo unlimited", "holo first shadowless", "holo 1999-2000-copyright", "normal staff+worlds-2007", "normal winner|cosmos", "reverse cosmos", "normal jumbo", "normal"]);
});

test("two spellings and two orders of the same stamps are one version", () => {
  const listed = listedIn(card([{ stamp: ["Set Logo", "staff"], thirdParty: { cardmarket: 9 } }, { stamp: ["staff", "set-logo "], thirdParty: { cardmarket: 7, tcgplayer: 5 } }, { stamp: ["staff", "set-logo"] }]));
  expect(listed).toMatchObject({ isRepeated: true, spellings: { "Set Logo": "set-logo", "set-logo ": "set-logo" } });
  expect(listed.versions).toMatchObject([{ detail: "set-logo+staff", products: { cardmarket: ["7", "9"], tcgplayer: ["5"] } }]);
});

test("the product of the card is only for the versions that are that product", () => {
  const listed = listedIn(card(
    [{}, { type: "reverse", thirdParty: { cardmarket: 2 } }, { stamp: ["set-logo"] }, { stamp: ["1st-edition"] }, { stamp: ["1st-edition", "staff"] }, { stamp: ["staff"] }, { foil: "cosmos" }, { stamp: ["set-logo"], foil: "cosmos" }],
    { thirdParty: { cardmarket: 1 } },
  ));
  expect(listed.versions.map((version) => [wordsOf(version), ...version.products.cardmarket])).toEqual([
    ["normal", "1"], ["reverse", "2"], ["normal set-logo", "1"], ["normal first", "1"], ["normal first staff"], ["normal staff"], ["normal cosmos"], ["normal set-logo|cosmos"],
  ]);
  expect(listed.otherProducts).toBe(4);
});

test("an invented list is never believed: the finishes are the ones with a price", () => {
  expect(listedIn(card(GENERATED, { ...priced("normal", "reverse-holofoil", "1st-edition"), thirdParty: { cardmarket: 1 } }))).toMatchObject({
    from: "priced", unknownPrices: ["1st-edition"], versions: [{ finish: "normal", products: { cardmarket: ["1"] } }, { finish: "reverse", products: { cardmarket: ["1"] } }],
  });
  expect(listedIn(card(GENERATED, priced("holofoil"))).versions.map(wordsOf)).toEqual(["holo"]);
  expect(listedIn(card(undefined, priced("holofoil"))).versions.map(wordsOf)).toEqual(["holo"]);
  for (const nothing of [{}, { pricing: null }, { pricing: { tcgplayer: null } }, priced()]) expect(listedIn(card(GENERATED, nothing))).toMatchObject({ from: "unknown", versions: [] });
});

test("a finish or a size that we do not have leaves out only its version", () => {
  expect(listedIn(card([{}, { type: "cosmic" }, { size: "giant" }]))).toMatchObject({ versions: [{ finish: "normal" }], leftOut: ["cosmic standard", "normal giant"] });
  expect(listedIn(card([{ type: "cosmic" }], priced("holofoil")))).toMatchObject({ from: "priced", versions: [{ finish: "holo" }], leftOut: ["cosmic standard"] });
});

let next = 1;
const saved = (finish: string, sourceId: string | null, rest: Partial<SavedVersion> = {}): SavedVersion => ({
  variantId: String(next++), printingId: "1", finish, edition: "none", detail: "", size: "standard", isManual: false, sourceId, unconfirmed: false, products: { cardmarket: [], tcgplayer: [] }, ...rest,
});
const plan = (source: SourceCard, versions: SavedVersion[]) => {
  const { versions: written, gone } = toWrite(source, listedIn(source), versions);
  return { written: written.map((version) => wordsOf(version) + (version.unconfirmed ? "?" : "")), gone: gone.map(wordsOf) };
};

test("without anything to go by a card gets one normal to confirm, and only when it has no version", () => {
  const nothing = card(GENERATED);
  expect(plan(nothing, [])).toEqual({ written: ["normal?"], gone: [] });
  expect(plan(nothing, [saved("holo", "v1")])).toEqual({ written: [], gone: [] });
  expect(plan(nothing, [saved("holo", "generated")])).toEqual({ written: ["holo"], gone: [] });
  expect(plan(nothing, [saved("normal", "generated", { unconfirmed: true })])).toEqual({ written: ["normal?"], gone: [] });
});

test("better answers take the place of the made up versions, and worse ones of nothing", () => {
  const unconfirmed = saved("normal", "generated", { unconfirmed: true });
  expect(plan(card(GENERATED, priced("holofoil")), [unconfirmed])).toEqual({ written: ["holo"], gone: ["normal"] });
  expect(plan(card(GENERATED, priced("normal")), [unconfirmed])).toEqual({ written: ["normal"], gone: [] });
  expect(plan(card(GENERATED, priced("normal")), [saved("normal", "generated"), saved("reverse", "generated")])).toEqual({ written: ["normal"], gone: [] });
  expect(plan(card([{ type: "holo" }]), [unconfirmed, saved("reverse", "generated"), saved("holo", "generated"), saved("normal", "generated", { isManual: true, detail: "mine" })]))
    .toEqual({ written: ["holo"], gone: ["normal", "reverse"] });
  // a real list that goes away, or that loses a version
  expect(plan(card(GENERATED, priced("holofoil")), [saved("holo", "v1", { edition: "unlimited" })])).toEqual({ written: [], gone: [] });
  expect(plan(card([{ type: "holo" }]), [saved("holo", "v1"), saved("reverse", "v2")])).toEqual({ written: ["holo"], gone: [] });
});

test("the key has the four columns, and none can be taken for another", () => {
  const key = { finish: "normal", edition: "none", detail: "", size: "standard" };
  expect(new Set([key, { ...key, detail: "none" }, { ...key, edition: "first" }, { ...key, size: "jumbo" }].map(keyOf)).size).toBe(4);
});
