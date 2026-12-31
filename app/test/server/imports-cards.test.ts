// The card of each row of a file (WU-52, step 4).
import pg from "pg";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { TEXTS } from "@/i18n/texts.ts";
import { findCards } from "@/server/imports/match.ts";
import type { Raw } from "@/server/imports/values.ts";
import { addCards, asOwner, version } from "./cards.ts";
import { newPerson } from "./help.ts";
import { addHardCards, open, rowsIn, told } from "./imports.help.ts";

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await addHardCards();
});

type Cells = Partial<Record<"code" | "name" | "set" | "setname" | "number" | "game" | "rarity" | "language" | "finish" | "edition" | "detail", string>>;
/** A file with one row for each of these, and what the app says of them. */
async function look(...rows: Cells[]) {
  const who = await newPerson();
  const titles = ["code", "name", "set", "setname", "number", "game", "rarity", "language", "finish", "edition", "detail"] as const;
  const draft = await open(who, [titles.join(";"), ...rows.map((row) => titles.map((title) => row[title] ?? "").join(";"))].join("\n"));
  expect(draft.counts!.rows).toBe(rows.length);
  return rowsIn(who, draft);
}

describe("each row finds its card", () => {
  const LIST = "La Leggenda del Drago Bianco Occhi Blu";
  const cases: [Cells, string][] = [
    // by the printed code, whole or in pieces
    [{ code: "LOB-005" }, "ready: LOB Dark Magician LOB-005"],
    [{ code: "LDD-I005" }, "ready: LOB Dark Magician LOB-005"],
    [{ code: "MEW 199/165" }, "ready: MEW Charizard ex 199/165"],
    [{ code: "199/165" }, "ready: MEW Charizard ex 199/165"],
    [{ set: "lob", number: "005" }, "ready: LOB Dark Magician LOB-005"],
    [{ set: "151", number: "6" }, "ready: MEW Charizard ex 006/165"],
    [{ set: "Lost Origin", number: "TG01" }, "ready: LOR:TG Parasect TG01"],
    [{ set: "khm", number: "277" }, "ready: KHM Alrund's Epiphany 277"],
    [{ code: "277", set: "khm" }, "ready: KHM Alrund's Epiphany 277"],
    [{ code: "SGX3-ENA01" }, "ready: SGX3 Vampire Lord SGX3-ENA01"],
    // the numbers of the Italian expansions
    [{ set: "LDD", number: "003" }, "ready: LOB Dark Magician LOB-E003"],
    [{ set: "LDD-I", number: "003" }, "ready: LOB Dark Magician LOB-E003"],
    [{ set: "ABPF-ITSE", number: "1" }, "ready: ABPF Dandylion ABPF-ENSE1"],
    [{ set: "Mazzo Introduttivo: Kaiba", number: "022" }, "ready: SDK Ryu-Kishin Powered SDK-E022"],
    [{ set: "Mazzo Introduttivo: Kaiba", number: "022", language: "en" }, "ready: SDK Dark Hole SDK-022"],
    [{ set: LIST, number: "026" }, "many: LOB-026 Common, LOB-E026 Common"],
    [{ set: LIST, number: "026", name: "Root Water" }, "ready: LOB Root Water LOB-E026"],
    // The List, whose numbers are codes of other sets
    [{ set: "The List", code: "KHM-380" }, "ready: PLST Doomskar KHM-380"],
    [{ set: "PLST", number: "MRD-90" }, "ready: PLST Fiery Gambit MRD-90"],
    [{ set: "PLST", code: "MRD-90" }, "ready: PLST Fiery Gambit MRD-90"],
    // one code for two games, and what tells them apart
    [{ set: "MRD", number: "126" }, "many: MRD 126 Uncommon, MRD-126 Ultra Rare"],
    [{ set: "MRD", number: "126", game: "Magic" }, "ready: MRD One Dozen Eyes 126"],
    [{ set: "MRD", number: "126", name: "Barrel Dragon" }, "ready: MRD Barrel Dragon MRD-126"],
    // the rarity makes the list shorter, and never empty
    [{ code: "BLCR-EN101" }, "many: BLCR-EN101 Secret Rare, BLCR-EN101 Starlight Rare"],
    [{ code: "BLCR-EN101", rarity: "secret rare" }, "ready: BLCR Ash Blossom & Joyous Spring BLCR-EN101"],
    [{ code: "BLCR-EN101", rarity: "Common" }, "many: BLCR-EN101 Secret Rare, BLCR-EN101 Starlight Rare"],
    // by the name, in every language, and only in the set of the file
    [{ name: "sangan", set: "DB18" }, "ready: DB18 Sangan DB18-EN001"],
    [{ name: "Vulpix" }, "ready: MEW Vulpix 037/165"],
    [{ name: "PIKACHU", set: "Set Base" }, "ready: BS Pikachu 58/102"],
    [{ name: "Fulmine" }, "ready: FIN Lightning Bolt 116"],
    [{ name: "Vulpix", set: "Base Set" }, "missing"],
    [{ name: "Vulpix", set: "A Set of Nobody" }, "missing"],
    [{ name: "Lightning Bolt", game: "Pokémon" }, "missing"],
    [{ name: "Vulpix", game: "Chess" }, "missing"],
    [{ code: "NOBODY-001" }, "missing"],
    // a code and a name that do not agree
    [{ code: "LOB-001", name: "Vulpix" }, "conflict: LOB-001 Ultra Rare, MEW 037/165 Common"],
    [{ code: "LOB-005", name: "Dark Magician (Ultra)" }, "ready: LOB Dark Magician LOB-005"],
    [{ name: "Vulpix", set: "MEW", number: "999" }, "code: MEW 037/165 Common"],
    // the source does not list it any more
    [{ code: "NECH-EN099" }, "ready: NECH The Forgotten Challenger NECH-EN099"],
    [{ set: "khm", number: "277-old35" }, "missing"], // joined to another one by an import, as nothing says that it is still a card
    [{}, "missing"],
  ];
  test("in one file", async () => {
    const rows = await look(...cases.map(([cells]) => (Object.keys(cells).length ? cells : { rarity: "Common" })));
    expect(rows.map((row, i) => [cases[i]![0], told(row)])).toEqual(cases);
  });
});

test("a withdrawn card of Magic that the source still names is found by the number of the catalogue, and only by it", async () => {
  const { printingId } = await version("khm 277-old35");
  await asOwner((owner) => owner.query("INSERT INTO catalog.printing_ref (source_id, external_id, printing_id) SELECT source_id, 'withdrawn', $1 FROM ingest.source WHERE code = 'scryfall'", [printingId]));
  const [exact, plain] = await look({ set: "khm", number: "277-old35" }, { set: "khm", number: "277" });
  expect([exact!.printing!.printingId, plain!.printing!.name.text]).toEqual([printingId, "Alrund's Epiphany"]);
});

test("the row says how its card was found, in which language the code is, and which versions there are", async () => {
  const [code, italian, english, name, says] = await look({ code: "LOB-005" }, { code: "LDD-I005" }, { code: "SGX3-ENA01" }, { name: "Vulpix" }, { code: "SGX3-ENA01", language: "de" });
  expect([code, italian, english, name, says].map((row) => [row!.foundBy, row!.lang])).toEqual([["code", "it"], ["code", "it"], ["code", "en"], ["name", "it"], ["code", "de"]]);
  expect(name!.versions.map(({ finish, detail }) => [finish, detail])).toEqual([["normal", ""], ["reverse", ""], ["reverse", "masterball"]]);
  expect(name!.version).toEqual(name!.versions[0]);
});

test("the version of the file, and the first one when it says nothing", async () => {
  const rows = await look(
    { code: "LOB-005" }, { code: "LOB-005", edition: "Unlimited" }, { code: "LOB-005", finish: "First Edition" }, { code: "LOB-005", edition: "limited" }, { code: "LOB-005", finish: "foil" },
    { set: "JTG", number: "30" }, { set: "JTG", number: "30", detail: "Jumbo" }, { set: "JTG", number: "30", detail: `${TEXTS.it.common.stamp["set-logo"]} ${TEXTS.it.common.stamp.cosmos}` },
    { set: "MEW", number: "37", finish: "foil" }, { set: "MEW", number: "37", finish: "reverse", detail: "master ball" },
  );
  expect(rows.map(({ state, version, problems }) => [state, version && [version.finish, version.edition, version.detail, version.size].filter((word) => !["none", "standard", ""].includes(word)).join(" "), ...problems.map(({ field, problem }) => `${field} ${problem}`)])).toEqual([
    ["ready", "normal first"], ["ready", "normal unlimited"], ["ready", "normal first"], ["bad", null, "edition variant"], ["bad", null, "finish variant"],
    ["ready", "holo"], ["ready", "holo jumbo"], ["ready", "holo set-logo|cosmos"], ["bad", null, "finish variant"], ["ready", "reverse masterball"],
  ]);
});

test("fifty cards to choose from, and the others are counted", async () => {
  const cards = Array.from({ length: 53 }, (_, i) => ({ number: `${i + 1}`, name: "Swamp", rarity: "Common", versions: { normal: i + 1 } }));
  await addCards({ game: "magic", code: "swp", slug: "swp", name: "Swamps", released: "2020-01-01", cards });
  const [row] = await look({ name: "Swamp" });
  expect(row!.doubt).toMatchObject({ reason: "many", others: 3, cards: { length: 50 } });
  expect(row!.doubt!.cards[0]).toMatchObject({ name: { text: "Swamp" }, rarity: "Common", price: expect.any(String) });
});

test("seven queries at most, the same for one row and for five thousand", async () => {
  const query = vi.spyOn(pg.Client.prototype, "query");
  const queries = async (rows: Raw[]) => {
    query.mockClear();
    await findCards(rows);
    return query.mock.calls.length;
  };
  const row = (i: number): Raw => ({ code: `LOB-${i}`, name: `Vulpix ${i % 9}`, set: "MEW", number: `${i}/165` });
  const one = await queries([row(1)]);
  expect(one).toBeLessThanOrEqual(7);
  expect(await queries(Array.from({ length: 5_000 }, (_, i) => row(i)))).toBe(one);
  query.mockRestore();
});
