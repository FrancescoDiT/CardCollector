// A card in few words (src/server/sql/printing.ts), the same on every screen.
import { expect, test, vi } from "vitest";
import * as cards from "@/server/cards/cards.ts";
import * as collections from "@/server/collections/collections.ts";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import { codeIn, ofCopy, printingBrief, rarityTells, sameCards, tellsOf, toGet, type RowOf } from "@/server/sql/printing.ts";
import * as trades from "@/server/trades/trades.ts";
import { asOwner, version, type Version } from "./cards.ts";
import { make, put } from "./collections.help.ts";
import { done, mario, newPerson, own } from "./help.ts";

vi.mock("@/server/images/fill.ts", () => ({ fillPictures: vi.fn() }));

const italian = { ...mario, language: "it" as const };

/** What one row `p` of `catalog.printing` answers. */
async function of<Value>({ printingId }: Version, expression: ReturnType<typeof sql<Value>>): Promise<Value> {
  const { rows: [row] } = await sql<{ value: Value }>`SELECT ${expression} AS value FROM catalog.printing p WHERE p.printing_id = ${printingId}`.execute(db);
  return row!.value;
}
const brief = async (card: Version, who = mario, row?: RowOf) => of(card, printingBrief(who, "p", row));
const written = async (card: Version, who = mario) => {
  const { code, number, name, rarity } = await brief(card, who);
  return [code, number, name.text, rarity && `${rarity.name} ${rarity.tier}`];
};

test("code, number, name and rarity", async () => {
  expect(await written(await version("LOB-005"))).toEqual(["LOB-005", "LOB-005", "Dark Magician", "Ultra Rare 4"]);
  expect(await written(await version("LOB-005"), italian)).toEqual(["LDD-I005", "LOB-005", "Mago Nero", "Ultra Rare 4"]);
  expect(await written(await version("LOB-EN005"), italian)).toEqual(["LOB-EN005", "LOB-EN005", "Mago Nero", "Ultra Rare 4"]); // nobody has read its Italian code
  expect(await written(await version("DB18"))).toEqual(["DB18", "DB18", "Sangan", "Rare 2"]); // without a dash
  expect(await written(await version("MEW 199"))).toEqual(["MEW 199/165", "199/165", "Charizard ex", "Special illustration rare 5"]);
  expect(await written(await version("PAF 012"))).toEqual(["PAF 012/091", "012/091", "Entei", "Rare 3"]);
  expect(await written(await version("DAA 20"))).toEqual(["DAA 20/189", "20/189", "Charizard VMAX", "Holo Rare VMAX 4"]);
  expect(await written(await version("AOR 75a"))).toEqual(["AOR 75a", "75a", "Hex Maniac", "Uncommon 2"]);
  expect(await written(await version("SVP SWSH020"))).toEqual(["SVP SWSH020", "SWSH020", "Pikachu", "Promo 3"]); // no total on the card
  expect(await written(await version("fin 115"))).toEqual(["FIN 115", "115", "Sephiroth, Fabled SOLDIER", "Mythic 4"]);
  expect(await written(await version("khm 277-old35"))).toEqual(["KHM 277", "277", "Showdown of the Skalds", "Rare 3"]);
  expect(await written(await version("plst KHM-380"))).toEqual(["PLST KHM-380", "KHM-380", "Doomskar", "Rare 3"]);
  expect(await written(await version("SR03-ENTKN"))).toEqual(["SR03-ENTKN", "SR03-ENTKN", "Ancient Gear Token", null]); // the source knows no rarity
});

test("a name that exists only in Italian is that one, with its language", async () => {
  const card = await version("phpr 1");
  await asOwner(async (owner) => {
    await owner.query("DELETE FROM catalog.card_i18n WHERE card_id = $1", [card.cardId]);
    await owner.query("INSERT INTO catalog.card_i18n (card_id, lang_code, name) VALUES ($1, 'it', 'Arena Italiana')", [card.cardId]);
  });
  expect((await brief(card, italian)).name).toEqual({ text: "Arena Italiana", lang: "it" });
  expect((await brief(card)).name).toEqual({ text: "Arena", lang: "en" });
});

test("the code of each language, null when nobody knows it", async () => {
  const codes = async (card: Version) => [await of(card, codeIn("p", sql`'en'`)), await of(card, codeIn("p", sql`'it'`)), await of(card, codeIn("p", sql`'fr'`))];
  expect(await codes(await version("LOB-005"))).toEqual(["LOB-005", "LDD-I005", null]);
  expect(await codes(await version("LOB-EN005"))).toEqual(["LOB-EN005", null, null]);
  expect(await codes(await version("MEW 199"))).toEqual(["MEW 199/165", "MEW 199/165", null]);
  expect(await codes(await version("MEW 165"))).toEqual(["MEW 165/165", null, null]);
});

test("the code of a copy is the one of its language, then the one of the interface", async () => {
  const codeOf = async (code: string, who: typeof mario, row?: RowOf) => (await brief(await version(code), who, row)).code;
  const [en, it, de] = [sql`'en'`, sql`'it'`, sql`'de'`].map((lang) => ofCopy(lang));
  expect([await codeOf("LOB-005", italian, en), await codeOf("LOB-005", italian, it), await codeOf("LOB-005", italian, de)]).toEqual(["LOB-005", "LDD-I005", "LDD-I005"]);
  expect([await codeOf("LOB-005", mario, en), await codeOf("LOB-005", mario, it), await codeOf("LOB-005", mario, de)]).toEqual(["LOB-005", "LDD-I005", "LOB-005"]);
  expect(await codeOf("LOB-EN005", italian, it)).toBe("LOB-EN005"); // nobody has read its Italian code
  // Without a copy the interface decides, also for a wish that asks for a language.
  expect([await codeOf("LOB-005", italian), await codeOf("LOB-005", italian, toGet(sql`'en'`))]).toEqual(["LDD-I005", "LDD-I005"]);
});

test("the code beside a copy is the same in the list, the binder, the collections, the history and the duplicates", async () => {
  const who = { ...(await newPerson()), language: "it" as const };
  const [card, both] = [await version("LOB-005", "first"), await version("LOB-001", "first")];
  const holding = await own(who, card.variantId, 3, { lang: "en" });
  for (const lang of ["en", "it"]) await own(who, both.variantId, 2, { lang });
  const collection = await make(who, "Mine");
  await put(who, collection, [holding, 1]);
  const kinds = [["LDD-I001", "it"], ["LOB-001", "en"], ["LOB-005", "en"]];
  const said = (rows: readonly { printing: { code: string }; lang: string }[]) => rows.map(({ printing, lang }) => [printing.code, lang]).sort();
  expect(said(done(await cards.list(who, { filters: {} })).data.items)).toEqual(kinds);
  expect(said(done(await copies.history(who, {})).data.items.flatMap((item) => (item.type === "movement" ? [item.copy] : [])))).toEqual(kinds);
  const [pocket] = done(await collections.binder(who, { collectionId: collection, from: 1, pages: 1 })).data.sheets[0]!.pockets;
  expect(pocket).toMatchObject({ kind: "card", lang: "en", printing: { code: "LOB-005" } });
  expect(done(await collections.offer(who, { collectionId: collection })).data.items.map(({ printing }) => printing.code).sort()).toEqual(["LDD-I001", "LOB-001", "LOB-005"]);
  // A row of the duplicates can have more languages. Then its code is the one of the interface.
  const offered = done(await trades.list(who, {})).data.items.map(({ printing, offers }) => [printing.code, offers.map(({ lang }) => lang).join(" ")]).sort();
  expect(offered).toEqual([["LDD-I001", "en it"], ["LOB-005", "en"]]);
});

test("the rarity is written beside the code when the set has the same code in another one, also when it is withdrawn", async () => {
  const tells = async (code: string, which?: Parameters<typeof version>[2]) => of(await version(code, null, which), rarityTells("p"));
  expect(await tells("RA05-EN057", { rarity: "Secret Rare" })).toBe(true);
  expect(await tells("BLCR-EN101", { rarity: "Starlight Rare" })).toBe(true);
  expect(await tells("BLCR-EN015", { name: "Crystal Beast Rainbow Dragon" })).toBe(false); // two cards, one rarity
  expect(await tells("LOB-005")).toBe(false);
  expect(await tells("fin 300")).toBe(false);
  await asOwner((owner) => owner.query("UPDATE catalog.printing SET retired_on = current_date WHERE collector_number = 'BLCR-EN101' AND rarity_id = (SELECT rarity_id FROM catalog.rarity WHERE name = 'Starlight Rare')"));
  expect(await tells("BLCR-EN101", { rarity: "Secret Rare" })).toBe(true);
});

test("every id that is the same card", async () => {
  const same = async ({ cardId }: Version) =>
    (await sql<{ code: string }>`SELECT s.code || ' ' || p.collector_number AS code FROM catalog.printing p JOIN catalog.card_set s USING (set_id) WHERE p.card_id IN ${sameCards(sql`${cardId}`)} ORDER BY 1`
      .execute(db)).rows.map(({ code }) => code);
  expect(await same(await version("LOB-005"))).toEqual(["CHIM CHIM-EN053", "CHIM CHIM-EN053", "DB1 DB1-EN102", "LOB LOB-005", "LOB LOB-EN005"]);
  expect(await same(await version("khm 10"))).toEqual(["khm 10", "plst KHM-380"]);
  expect(await same(await version("BS 58"))).toEqual(["BS 58", "LOR:TG TG12", "MEW 173", "SVP SWSH020"]); // the source gives a card to each printing
  expect(await same(await version("MEW 165"))).toEqual(["CEL 11", "MEW 165"]);
});

// ---------- pictures ----------

const picture = (card: string, lang: string) => `https://pictures.test/${card}-${lang}.jpg`;
/** Pictures in these languages. No card of the small database has one. */
const draw = async ({ printingId }: Version, faces: Record<string, string>) =>
  asOwner(async (owner) => {
    for (const [lang, address] of Object.entries(faces)) {
      await owner.query(
        `INSERT INTO catalog.printing_i18n (printing_id, lang_code, image_large_url) VALUES ($1, $2, $3)
         ON CONFLICT (printing_id, lang_code) DO UPDATE SET image_large_url = excluded.image_large_url`, [printingId, lang, address]);
    }
  });

test("the picture is the one of the copy, of what is wished, or of the interface, and then the English one", async () => {
  const [both, onlyEnglish, onlyFrench, none] = [await version("khm 1"), await version("khm 2"), await version("khm 10"), await version("khm 277")];
  await draw(both, { it: picture("1", "it"), en: picture("1", "en") });
  await draw(onlyEnglish, { en: picture("2", "en") });
  await draw(onlyFrench, { fr: picture("10", "fr") });
  const shown = async (who: typeof mario, row?: RowOf) => Promise.all([both, onlyEnglish, onlyFrench, none].map(async (card) => (await brief(card, who, row)).picture?.lang ?? null));
  // mario reads in English, and his new cards are Italian
  expect(await shown(mario)).toEqual(["en", "en", null, null]);
  expect(await shown(italian)).toEqual(["it", "en", null, null]);
  expect(await shown(mario, toGet())).toEqual(["it", "en", null, null]);
  expect(await shown(mario, toGet(sql`'fr'`))).toEqual(["it", "en", "fr", null]);
  expect(await shown(italian, ofCopy(sql`'en'`))).toEqual(["en", "en", null, null]);
  expect(await shown(mario, ofCopy(sql`'it'`))).toEqual(["it", "en", null, null]);
});

// ---------- the label of a pocket ----------

const tells = async (inside: Version[], asked = inside) => {
  const found = await tellsOf(db, asked.map(({ variantId }) => variantId), sql`SELECT unnest(${inside.map(({ variantId }) => variantId)}::bigint[]) AS variant_id`);
  return asked.map(({ variantId }) => found.get(variantId) ?? []);
};

test("a pocket says what tells it from the others with the same picture", async () => {
  const [normal, reverse, other] = [await version("MEW 037", "normal"), await version("MEW 037", "reverse"), await version("MEW 199")];
  expect(await tells([normal, reverse, other])).toEqual([["version"], ["version"], []]);
  expect(await tells([normal, other])).toEqual([[], []]);
  expect(await tells([normal, reverse], [reverse])).toEqual([["version"]]); // a page of a longer binder

  const [first, english, dark] = [await version("LOB-005", "first"), await version("LOB-EN005"), await version("DB1-EN102")];
  expect(await tells([first, english, dark])).toEqual([[], [], []]); // three pictures, as far as anybody knows
  for (const card of [first, english, dark]) await draw(card, { en: picture("magician", "en") });
  expect(await tells([first, english])).toEqual([["number"], ["number"]]);
  expect(await tells([first, english, dark])).toEqual([["set", "number"], ["set", "number"], ["set"]]);

  const rarities = [await version("RA05-EN057", null, { rarity: "Super Rare" }), await version("RA05-EN057", null, { rarity: "Ultra Rare" })];
  expect(await tells(rarities)).toEqual([["rarity"], ["rarity"]]);
});

test("the language of a picture does not make two pictures", async () => {
  const [a, b] = [await version("fin 300", "normal"), await version("fin 301", "normal")];
  await draw(a, { en: picture("island", "en"), it: picture("island", "it") });
  await draw(b, { en: picture("island", "en") });
  expect(await tells([a, b])).toEqual([["number"], ["number"]]);
  await draw(b, { en: picture("another-island", "en") });
  expect(await tells([a, b])).toEqual([[], []]);
});
