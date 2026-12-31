import { expect, test } from "vitest";
import { SEARCH_PAGES } from "@/contracts/catalogue.ts";
import * as catalogue from "@/server/catalogue/catalogue.ts";
import { lookUp } from "@/server/catalogue/by-code.ts";
import { sql, db } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { addCards, asOwner, version, type Card } from "./cards.ts";
import { anna, done, mario, newPerson, own, refused } from "./help.ts";

const italian: Viewer = { ...mario, language: "it" };
type Named = { code: string; name: { text: string } };
const written = ({ code, name }: Named) => `${code} ${name.text}`;
const search = async (who: Viewer, input: Parameters<typeof catalogue.search>[1]) => done(await catalogue.search(who, input)).data;
const found = async (query: string, game: "yugioh" | "pokemon" | "magic" | null = null, who = mario) => (await search(who, { query, game })).items.map(written);
const idOf = async ({ userId }: Viewer, table: "collection" | "custom_set", name: string) =>
  (await sql<{ id: string }>`SELECT ${sql.ref(`${table}_id`)}::text AS id FROM ${sql.table(`portfolio.${table}`)} WHERE user_id = ${userId} AND name = ${name}`.execute(db)).rows[0]!.id;

// ---------- the live search ----------

test("the same code and the same name come first, then the start of a name, of a code and of a word", async () => {
  const card = (number: string, name: string): Card => ({ number, name, versions: { normal: null } });
  await addCards({ game: "pokemon", code: "ORD", slug: "ord", name: "Order", released: "2024-01-01", official: 190, cards: [
    card("001", "Deep Qilin"), card("002", "Qilin Rider"), card("003", "Qilin"), card("004", "Aqilin"), card("100", "Zero"), card("110", "Ampere") ] });
  expect(await found("qilin")).toEqual(["ORD 003/190 Qilin", "ORD 002/190 Qilin Rider", "ORD 001/190 Deep Qilin", "ORD 004/190 Aqilin"]);
  expect(await found("ord 1")).toEqual(["ORD 001/190 Deep Qilin", "ORD 100/190 Zero", "ORD 110/190 Ampere", "SGX3-ENA01 Vampire Lord"]);

  expect((await found("LOB-005"))[0]).toBe("LOB-005 Dark Magician");
  expect((await found("PAL 1"))[0]).toBe("PAL 001/193 Hoppip");
  expect(await found("4/102")).toEqual(["BS 4/102 Charizard", "BS 44/102 Bulbasaur", "BS 14/102 Raichu"]);
  expect((await found("5", "pokemon")).slice(0, 2)).toEqual(["MT 5/123 Celebi", "BS 5/102 Clefairy"]);
  expect(await found("blue")).toEqual(["JUMP-EN001 Blue-Eyes White Dragon", "LOB-001 Blue-Eyes White Dragon", "TMRW-EN001 Blue-Eyes White Dragon"]);
});

test("equal cards go by the name in the language of the interface, then by number", async () => {
  await addCards({ game: "magic", code: "ord", slug: "ord", name: "Order", released: "2024-01-01", cards: [
    { number: "1", name: "Quokka Ox", it: "Quokka Zebù", versions: { normal: null } }, { number: "2", name: "Quokka Yak", it: "Quokka Bue", versions: { normal: null } } ] });
  expect(await found("quokka")).toEqual(["ORD 1 Quokka Ox", "ORD 2 Quokka Yak"]);
  expect(await found("quokka", null, italian)).toEqual(["ORD 2 Quokka Bue", "ORD 1 Quokka Zebù"]);
  expect(await found("island")).toEqual(["FIN 300 Island", "FIN 301 Island", "10E 372 Island"]);
});

test("a row says prices, copies, wishes and alerts of the person", async () => {
  const one = async (who: Viewer, code: string) => (await search(who, { query: code })).items.find((item) => item.code === code)!;
  expect(await one(mario, "LOB-005")).toMatchObject({
    name: { text: "Dark Magician", lang: "en" }, otherName: { text: "Mago Nero", lang: "it" }, lowest: "40.00", manyVersions: true, copies: 4, wishes: 0, alert: true, artist: null, picture: null });
  expect(await one(anna, "LOB-005")).toMatchObject({ copies: 5, alert: true });
  expect(await one(italian, "LDD-I005")).toMatchObject({ name: { text: "Mago Nero" }, otherName: { text: "Dark Magician", lang: "en" } });
  expect(await one(mario, "MEW 151/165")).toMatchObject({ otherName: { text: "Mew-ex" }, lowest: "4.00", manyVersions: true, copies: 0, wishes: 1, alert: false });
  expect(await one(mario, "BS 4/102")).toMatchObject({ otherName: null, lowest: "420.00", wishes: 1 }); // the same name in both languages
  expect(await one(mario, "HOB 247")).toMatchObject({ lowest: "60.00", manyVersions: true }); // one version has no price
  expect(await one(mario, "SR03-ENTKN")).toMatchObject({ lowest: null, manyVersions: false, rarity: null });
  expect(await one(await newPerson(), "LOB-005")).toMatchObject({ copies: 0, wishes: 0, alert: false });
  const dollars = (await one({ ...mario, currency: "USD" }, "BS 4/102")).lowest;
  expect(Number(dollars)).toBeGreaterThan(420);
});

test("only the chosen game is in the list, the others are counted", async () => {
  expect(await search(mario, { query: "mrd 5", game: "magic" })).toMatchObject({ total: 1, elsewhere: 1, pages: 1, items: [{ code: "MRD 5" }] });
  expect(await search(mario, { query: "mrd 5" })).toMatchObject({ total: 2, elsewhere: 0 });
  expect(await search(mario, { query: "serra", game: "yugioh" })).toMatchObject({ total: 0, elsewhere: 1, pages: 1, items: [] });
  expect(await search(mario, { query: "-" })).toEqual({ items: [], page: 1, pages: 1, total: 0, elsewhere: 0 });
  expect(await found("forgotten challenger")).toEqual([]); // withdrawn, also for who has it
});

test("in a collection only what it takes is found", async () => {
  const inside = async (who: Viewer, collectionId: string, query: string) => (await search(who, { query, collectionId })).items.map(written);
  const named = (name: string) => idOf(mario, "collection", name);
  expect(await inside(mario, await named("Blue 151"), "charizard")).toEqual(["MEW 006/165 Charizard ex", "MEW 199/165 Charizard ex"]);
  expect(await inside(mario, await named("Blue wanted"), "magician")).toEqual(["LOB-005 Dark Magician"]);
  expect(await inside(mario, await named("Blue lands"), "island")).toHaveLength(3);
  expect(await inside(mario, await named("Blue lands"), "charizard")).toEqual([]);
  expect(await inside(mario, await named("Blue favourites"), "charizard")).toHaveLength(5);
  const hers = await idOf(anna, "collection", "Red 151");
  for (const query of ["charizard", "-"]) {
    expect(await catalogue.search(mario, { query, collectionId: hers })).toEqual(refused("notFound"));
    expect(await catalogue.search(mario, { query, collectionId: "999999999" })).toEqual(refused("notFound"));
  }
});

test("no more than twenty pages, and each card in one of them", async () => {
  const cards = Array.from({ length: 21 * 60 + 5 }, (_, i) => ({ number: String(i + 1), name: `Manifold ${i % 7}`, versions: { normal: null } }));
  await addCards({ game: "magic", code: "many", slug: "many", name: "Many", released: "2020-01-01", cards });
  const first = await search(mario, { query: "manifold" });
  expect(first).toMatchObject({ total: 1265, pages: SEARCH_PAGES, page: 1 });
  const all = [first, ...(await Promise.all(Array.from({ length: 19 }, (_, i) => search(mario, { query: "manifold", page: i + 2 }))))].flatMap(({ items }) => items);
  expect(new Set(all.map(({ printingId }) => printingId)).size).toBe(1200);
  expect(all.map(({ name }) => name.text)).toEqual(all.map(({ name }) => name.text).toSorted());
});

// ---------- the window of a custom set ----------

const forSet = async (query: string, game: "yugioh" | "pokemon" | "magic" | null = null) => done(await catalogue.searchForSet(mario, { query, game })).data;

test("the words of a name or of a code come before the ones of an expansion", async () => {
  const drag = await forSet("drag");
  expect(drag).toMatchObject({ foundBy: "name", total: 5 });
  expect(drag.items.map(written).toSorted()).toEqual([
    "BLCR-EN015 Crystal Beast Rainbow Dragon", "JUMP-EN001 Blue-Eyes White Dragon", "LOB-001 Blue-Eyes White Dragon", "SR03-EN001 Ancient Gear Reactor Dragon", "TMRW-EN001 Blue-Eyes White Dragon"]);
  expect(drag.all).toEqual(drag.items.map(({ printingId }) => printingId));
  // "Legend of Blue Eyes White Dragon": its other cards are apart
  expect(drag.around!.items.map(written)).toEqual(["LOB-005 Dark Magician", "LOB-010 Hitotsu-Me Giant", "LOB-E005 Celtic Guardian", "LOB-EN005 Dark Magician"]);
  expect(drag.around!.total).toBe(4);
});

test("without a name the cards of the expansion, of the rarity or of the artist take their place", async () => {
  const secret = await forSet("secret rare", "yugioh");
  expect(secret).toMatchObject({ foundBy: "details", around: null });
  expect(secret.items.map(({ rarity }) => rarity!.name).every((name) => name.includes("Secret Rare"))).toBe(true);
  expect(secret.total).toBe(secret.items.length);
  expect(secret.all).toHaveLength(secret.total);
  expect(secret.items.map(({ set }) => set.releasedOn!)).toEqual(secret.items.map(({ set }) => set.releasedOn!).toSorted());
  expect(await forSet("nobody has this")).toEqual({ foundBy: "name", total: 0, items: [], all: [], around: null });
  expect(await forSet("-")).toEqual({ foundBy: "name", total: 0, items: [], all: [], around: null });
});

test("the chosen game comes first, and the others stay", async () => {
  expect((await forSet("mrd 5", "magic")).items.map(written)).toEqual(["MRD 5 Blinding Beam", "MRD-005 Kojikocy"]);
  expect((await forSet("mrd 5", "yugioh")).items.map(written)).toEqual(["MRD-005 Kojikocy", "MRD 5 Blinding Beam"]);
});

test("over 500 cards nothing can be added at once, and there is no second list", async () => {
  const cards = Array.from({ length: 501 }, (_, i) => ({ number: String(i + 1), name: `Swarm ${i % 100}`, versions: { normal: null } }));
  await addCards({ game: "magic", code: "swrm", slug: "swrm", name: "Hive", released: "2020-01-01", cards });
  const swarm = await forSet("swarm");
  expect(swarm).toMatchObject({ foundBy: "name", total: 501, all: null, around: null });
  expect(swarm.items).toHaveLength(60);
  expect((await forSet("swarm 7")).all).toHaveLength((await forSet("swarm 7")).total);
  expect(await forSet("hive")).toMatchObject({ foundBy: "details", total: 501, all: null, around: null });
});

test("cards by their ids, from the oldest expansion and by number, each one once", async () => {
  const ids = await Promise.all([version("fin 115"), version("MEW 006"), version("LOB-E005"), version("LOB-005"), version("LOB-005"), version("NECH-EN099")]);
  const { data } = done(await catalogue.cards(mario, { printingIds: [...ids.map(({ printingId }) => printingId), "999999999"] }));
  expect(data.cards.map(written)).toEqual(["LOB-005 Dark Magician", "LOB-E005 Celtic Guardian", "NECH-EN099 The Forgotten Challenger", "MEW 006/165 Charizard ex", "FIN 115 Sephiroth, Fabled SOLDIER"]);
});

// ---------- versions ----------

const versions = async (code: string) => done(await catalogue.versions(mario, { printingId: (await version(code)).printingId })).data;
const words = (all: { finish: string; edition: string; detail: string; size: string }[]) => all.map(({ finish, edition, detail, size }) => [finish, edition, detail, size].filter((word) => !["none", "", "standard"].includes(word)).join(" "));

test("the usual version is the first one, and the lowest price is the one of the search", async () => {
  const magician = await versions("LOB-005");
  expect(words(magician.versions)).toEqual(["normal first", "normal unlimited"]);
  expect(magician.versions.map(({ price }) => price)).toEqual(["350.00", "40.00"]);
  expect(magician.card).toMatchObject({ code: "LOB-005", lowest: "40.00", copies: 4 });
  expect(words((await versions("SVP SWSH020")).versions)).toEqual(["holo", "holo set-logo|cosmos", "holo staff+worlds-2019", "holo jumbo"]);
  expect(words((await versions("MEW 037")).versions)).toEqual(["normal", "reverse", "reverse masterball"]);
  expect(words((await versions("MEW 165")).versions)).toEqual(["holo", "reverse"]);
  expect((await versions("HOB 247".toLowerCase())).versions.map(({ price }) => price)).toEqual(["60.00", null]);
});

test("in Base Set, where the source writes the first edition with its stamp, a form starts from the unlimited one", async () => {
  await addCards({ game: "pokemon", code: "BS", slug: "base1", name: "Base Set", released: "1999-01-09", cards: [
    { number: "2", name: "Blastoise", versions: { "holo first shadowless": 900, "holo shadowless": 300, "holo unlimited": 90 } }] });
  const { versions: all } = await versions("BS 2");
  expect(words(all)).toEqual(["holo unlimited", "holo shadowless", "holo first shadowless"]);
  expect(all[0]!.price).toBe("90.00");
});

test("the languages of a card, Italian and English first, each with its code", async () => {
  const card = await version("LOB-005");
  await asOwner((owner) => owner.query("INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code, image_small_url) VALUES ($1, 'de', NULL, 'https://pictures.test/de.jpg')", [card.printingId]));
  expect((await versions("LOB-005")).languages).toEqual([{ lang: "it", code: "LDD-I005", picture: false }, { lang: "en", code: "LOB-005", picture: false }, { lang: "de", code: null, picture: true }]);
  expect((await versions("MEW 165")).languages).toEqual([{ lang: "en", code: "MEW 165/165", picture: false }]);
});

test("a card that nobody can register, and one that does not exist, are not found", async () => {
  const { rows: [card] } = await sql<{ id: string }>`SELECT printing_id AS id FROM catalog.printing WHERE collector_number = 'MRD-999'`.execute(db);
  for (const printingId of [card!.id, "999999999"]) expect(await catalogue.versions(mario, { printingId })).toEqual(refused("notFound"));
});

// ---------- the quick entry ----------

const byCode = async (set: string, number: string | null = null) => {
  const { data } = done(await catalogue.byCode(mario, { set, number }));
  return { ...data, cards: data.cards.map(written) };
};

test.each<[string, string | null, string[]]>([
  ["LOB", "5", ["LOB-005 Dark Magician"]], ["LOB", "005", ["LOB-005 Dark Magician"]], 
  ["LOB", "IT005", ["LOB-005 Dark Magician", "LOB-E005 Celtic Guardian", "LOB-EN005 Dark Magician"]], // no Italian code of LOB is known, so what is English or has no language
  ["LDD", "I005", ["LOB-005 Dark Magician"]], ["LDD", "IT005", ["LOB-005 Dark Magician"]], ["LDD", "003", []],
  ["LOB", "E005", ["LOB-E005 Celtic Guardian"]], ["LOB", "EN005", ["LOB-EN005 Dark Magician"]],
  ["MEW", "199", ["MEW 199/165 Charizard ex"]], ["MEW", "199/165", ["MEW 199/165 Charizard ex"]], ["MEW", "37", ["MEW 037/165 Vulpix"]], ["DAA", "020", ["DAA 20/189 Charizard VMAX"]],
  ["LOR", "TG01", ["LOR:TG TG01 Parasect"]], ["LOR", "TG01/TG30", ["LOR:TG TG01 Parasect"]], ["LOR", "1", []], ["LOR", "116", ["LOR 116/196 Drapion"]],
  ["AOR", "75A", ["AOR 75a Hex Maniac"]], ["AOR", "75", []], ["7ED", "35★", ["7ED 35★ Serra Angel"]], ["SVP", "SWSH20", ["SVP SWSH020 Pikachu"]],
  ["PLST", "KHM-380", ["PLST KHM-380 Doomskar"]], ["SR03", "ENTKN", ["SR03-ENTKN Ancient Gear Token"]],
  ["NECH", "ENS10", ["NECH-ENS10 D/D/D Wave King Caesar"]], ["NECH", "ITS10", ["NECH-ENS10 D/D/D Wave King Caesar"]], ["NECH", "EN10", ["NECH-EN010 Performapal Lizardraw"]],
  ["SGX3", "ENA01", ["SGX3-ENA01 Vampire Lord"]], ["SGX3", "ITA01", ["SGX3-ENA01 Vampire Lord"]], ["SGX3", "EN001", []],
  ["EX", "6/165", ["EX 6/165 Charizard"]], ["MT", "5", ["MT 5/123 Celebi"]], ["PL", "10", ["PL 10/127 Manectric"]],
  ["MRD", "5", ["MRD-005 Kojikocy", "MRD 5 Blinding Beam"]], // of two games
  ["BLCR", "EN015", ["BLCR-EN015 Crystal Beast Rainbow Dragon", "BLCR-EN015 Awakening of the Crystal Ultimates"]],
  ["JUMP", "EN067", ["JUMP-EN067 Gorz the Emissary of Darkness"]],
  // without a separator
  ["DB18", null, ["DB18 Sangan"]], ["LOBEN005", null, ["LOB-EN005 Dark Magician"]], ["XY150A", null, ["XYP XY150a Yveltal EX"]], ["DAA020", null, ["DAA 20/189 Charizard VMAX"]],
  ["MEW199/165", null, ["MEW 199/165 Charizard ex"]], ["MEW37", null, ["MEW 037/165 Vulpix"]], ["LOB5", null, ["LOB-005 Dark Magician"]], ["37/165", null, ["MEW 037/165 Vulpix"]],
  ["199/165", null, ["MEW 199/165 Charizard ex"]], ["6/165", null, ["EX 6/165 Charizard", "MEW 006/165 Charizard ex"]],
])("%s %s", async (set, number, cards) => expect(await byCode(set, number)).toEqual({ knownSet: true, cards }));

test("a set without the number, a number alone and what nobody knows", async () => {
  expect(await byCode("MEW")).toEqual({ knownSet: true, cards: [] });
  expect(await byCode("LDD", "999")).toEqual({ knownSet: true, cards: [] });
  expect(await byCode("LOR:TG", "1")).toEqual({ knownSet: true, cards: [] });
  for (const [set, number] of [["3", null], ["5★", null], ["5★/102", null], ["NOBODY", "1"], ["16/53", null], ["%", "1"], ["(", null], ["\\", "1"]] as const) expect(await byCode(set, number)).toEqual({ knownSet: false, cards: [] });
  expect(await byCode("NECH", "EN099")).toEqual({ knownSet: true, cards: [] }); // withdrawn
});

test("one code in seven rarities, each card with its versions", async () => {
  const { data } = done(await catalogue.byCode(mario, { set: "RA05", number: "057" }));
  expect(data.cards).toHaveLength(7);
  expect(new Set(data.cards.map(({ rarity }) => rarity!.name)).size).toBe(7);
  expect(data.cards.every(({ versions }) => versions.length === 1 && versions[0]!.price !== null)).toBe(true);
  expect(data.cards.find(({ rarity }) => rarity!.name === "Secret Rare")).toMatchObject({ copies: 2, versions: [{ finish: "normal", edition: "first" }] });
});

test("many codes at once have the same answers as one by one, with the language and the withdrawn cards", async () => {
  const typed = [["LOB", "IT005"], ["LOB", "E005"], ["NECH", "EN099"], ["khm", "277"], ["khm", "277-old35"], ["DB18", null], ["NOBODY", "1"], ["LOB", "IT005"], ["SGX3", "ENA01"], ["mew", "199/165"], ["3", null]];
  const codes = typed.map(([set, number]) => ({ set: set!, number: number! }));
  const together = await lookUp(codes);
  expect(together).toEqual((await Promise.all(codes.map((code) => lookUp([code])))).flat());
  expect(together.map(({ lang }) => lang)).toEqual(["it", "en", "en", null, null, null, null, "it", "en", null, null]);
  expect(together.map(({ cards }) => cards.map(({ retired }) => retired))).toEqual([[false, false, false], [false], [true], [false], [true], [false], [], [false, false, false], [false], [false], []]);
  expect(await lookUp([])).toEqual([]);
});

// ---------- the search of everything ----------

const everything = async (who: Viewer, query: string, game: "yugioh" | "pokemon" | "magic" | null = null) => done(await catalogue.everything(who, { query, game })).data;

test("owned cards apart from the others, and never a card twice", async () => {
  const magicians = await everything(mario, "magician");
  expect(magicians.owned.map(written)).toEqual(["LOB-005 Dark Magician"]);
  expect(magicians).toMatchObject({ inList: 1, owned: [{ copies: 4 }], others: [{ copies: 0 }, { copies: 0 }, { copies: 0 }, { copies: 0 }] });
  expect(magicians.others.map(written)).not.toContain("LOB-005 Dark Magician");
  expect((await everything(mario, "forgotten challenger"))).toMatchObject({ owned: [{ code: "NECH-EN099" }], inList: 1, others: [] }); // withdrawn, and mario has it
  expect((await everything(await newPerson(), "forgotten challenger"))).toMatchObject({ owned: [], others: [] });
  expect(await everything(mario, "blinding beam")).toMatchObject({ owned: [], inList: 0, others: [{ code: "MRD 5" }] }); // none any more
});

test("the chosen game comes first, and only its owned cards are counted", async () => {
  const charizards = await everything(mario, "a", "magic");
  expect(charizards.owned[0]!.game).toBe("magic");
  expect(charizards.others[0]!.game).toBe("magic");
  const { inList } = await everything(mario, "a");
  expect(charizards.inList).toBeLessThan(inList);
});

test("when everything that comes first is owned, the others come from further on", async () => {
  const cards = Array.from({ length: 70 }, (_, i) => ({ number: String(i + 1), name: `Hoard ${String(i).padStart(2, "0")}`, versions: { normal: null } }));
  await addCards({ game: "magic", code: "hrd", slug: "hrd", name: "Treasure", released: "2020-01-01", cards });
  const who = await newPerson();
  for (let i = 1; i <= 66; i++) await own(who, (await version(`hrd ${i}`)).variantId);
  const hoard = await everything(who, "hoard");
  expect(hoard).toMatchObject({ inList: 66, owned: { length: 6 } });
  expect(hoard.others.map(written)).toEqual(["HRD 67 Hoard 66", "HRD 68 Hoard 67", "HRD 69 Hoard 68", "HRD 70 Hoard 69"]);
});

test("expansions by code, names and series, without the ones that the app never lists", async () => {
  const sets = async (query: string, game: "yugioh" | "pokemon" | "magic" | null = null) => (await everything(mario, query, game)).sets.map(({ code, name }) => `${code} ${name.text}`);
  expect(await sets("mrd", "magic")).toEqual(["MRD Mirrodin", "MRD Metal Raiders"]);
  expect(await sets("mrd", "yugioh")).toEqual(["MRD Metal Raiders", "MRD Mirrodin"]);
  expect(await sets("set base")).toEqual(["BS Base Set", "EX Expedition Base Set"]);
  expect(await sets("lost origin")).toEqual(["LOR Lost Origin", "LOR:TG Lost Origin Trainer Gallery"].sort());
  expect(await sets("renaissance")).toEqual([]);
  expect(await sets("next horizon")).toEqual(["NXT Next Horizon"]); // announced, no card yet
  await asOwner((owner) => owner.query("UPDATE catalog.card_set SET is_digital = true WHERE slug = 'phpr'"));
  expect(await sets("harperprism")).toEqual([]);
});

test("custom sets and collections of the person, by all the words of their name", async () => {
  expect(await everything(mario, "list blue")).toMatchObject({ customSets: [{ name: "Blue list", cards: 4, games: ["yugioh", "pokemon", "magic"] }], collections: [] });
  const { collections } = await everything(mario, "blue");
  expect(collections.map(({ name, hue, copies }) => [name, hue, copies])).toEqual([["Blue favourites", 210, 3], ["Blue 151", 30, 2], ["Blue wanted", 120, 1], ["Blue lands", 80, 2]]);
  expect(await everything(mario, "red")).toMatchObject({ customSets: [], collections: [] }); // they are of anna
  expect(await everything(mario, "-")).toEqual({ owned: [], inList: 0, others: [], sets: [], customSets: [], collections: [] });
});

test("the last things opened are as they are now, in the same order", async () => {
  const [card, list, collection] = [await version("LOB-005"), await idOf(mario, "custom_set", "Blue list"), await idOf(mario, "collection", "Blue lands")];
  const open = async (things: Parameters<typeof catalogue.opened>[1]["things"]) => done(await catalogue.opened(mario, { things })).data.things;
  expect(await open([{ kind: "collection", collectionId: collection }, { kind: "card", printingId: card.printingId }, { kind: "customSet", customSetId: list }, { kind: "set", setId: card.setId }])).toMatchObject([
    { kind: "collection", collection: { name: "Blue lands", copies: 2 } }, { kind: "card", card: { code: "LOB-005", copies: 4 } }, { kind: "customSet", customSet: { name: "Blue list", cards: 4 } }, { kind: "set", set: { code: "LOB" } }]);
  // what is gone, and what is of somebody else
  expect(await open([{ kind: "collection", collectionId: await idOf(anna, "collection", "Red lands") }, { kind: "set", setId: card.setId }, { kind: "customSet", customSetId: await idOf(anna, "custom_set", "Red list") },
    { kind: "card", printingId: "999999999" }])).toMatchObject([{ kind: "set", set: { code: "LOB" } }]);
});
