// The words of a search (src/server/sql/search.ts) and the lines that it reads, on the cards of test/database/small.ts.
import { beforeAll, expect, test } from "vitest";
import type { RawBuilder } from "kysely";
import { plain } from "@/lib/words.ts";
import { db, sql } from "@/server/db.ts";
import { found, hasWords, setWords, wholeCode } from "@/server/sql/search.ts";
import { addressOf, connect } from "../database/template.ts";
import { addCards, asOwner } from "./cards.ts";

const nobody = { versions: { normal: null } };
beforeAll(() =>
  addCards(
    { game: "pokemon", code: "TOT", slug: "tot", name: "A Set of 116", released: "2020-01-01", official: 116, cards: [{ number: "001", name: "Totodile", ...nobody }, { number: "025", name: "Pichu", ...nobody }] },
    { game: "pokemon", code: "UPR", slug: "upr", name: "A Set of 25", released: "2020-01-01", official: 25, cards: [{ number: "11", name: "Popplio", ...nobody }, { number: "24", name: "Fifty%_Off\\", ...nobody }] },
  ),
);

/** The cards that a condition finds: "LOB-005 Dark Magician". */
async function cards(where: RawBuilder<boolean>, set: string | null = null): Promise<string[]> {
  const { rows } = await sql<{ card: string }>`
    SELECT concat_ws(' ', CASE WHEN g.code <> 'yugioh' THEN upper(e.code) END, p.collector_number, c.name) AS card
      FROM catalog.printing_search s JOIN catalog.printing p USING (printing_id) JOIN catalog.card c USING (card_id) JOIN catalog.card_set e ON e.set_id = p.set_id JOIN catalog.game g ON g.game_id = p.game_id
     WHERE ${where} AND (${set}::text IS NULL OR e.slug = ${set}) ORDER BY e.released_on, s.order_number, p.printing_id`.execute(db);
  return rows.map(({ card }) => card);
}
const search = (query: string) => cards(found(query));

const MAGICIANS = ["LOB-005 Dark Magician", "LOB-EN005 Dark Magician", "DB1-EN102 Dark Magician", "CHIM-EN053 Dark Magician", "CHIM-EN053 Dark Magician"];

test.each([
  // names, in both languages, without accents and signs
  ["mago nero", MAGICIANS], ["DARK MAGICIAN", MAGICIANS], ["magician dark", MAGICIANS],
  ["dell'oscurità", ["JUMP-EN067 Gorz the Emissary of Darkness"]], ["delloscurita", ["JUMP-EN067 Gorz the Emissary of Darkness"]],
  ["ip masquerena", ["CHIM-EN050 I:P Masquerena"]], ["I:P mascherena", ["CHIM-EN050 I:P Masquerena"]], ["sp little knight", ["CHIM-EN051 S:P Little Knight"]],
  ["dd crow", ["SGX3-ENS01 D.D. Crow"]], ["ddd wave king", ["NECH-ENS10 D/D/D Wave King Caesar"]],
  ["one-winged", ["FIN 115 Sephiroth, Fabled SOLDIER"]], // the name printed on the card
  ["wear // tear", ["10E 165 Wear // Tear"]],
  // codes, with and without separators, and with zeros or without
  ["LOB005", ["LOB-005 Dark Magician"]], ["lob 005", ["LOB-005 Dark Magician", "LOB-E005 Celtic Guardian", "LOB-EN005 Dark Magician"]], ["LOB-005", ["LOB-005 Dark Magician", "LOB-E005 Celtic Guardian", "LOB-EN005 Dark Magician"]],
  ["LOB5", ["LOB-005 Dark Magician"]], ["LDD-I005", ["LOB-005 Dark Magician"]], ["lddi005", ["LOB-005 Dark Magician"]],
  ["DAA020", ["DAA 20 Charizard VMAX"]], ["DAA 020", ["DAA 20 Charizard VMAX"]], ["020/189", ["DAA 20 Charizard VMAX", "ASR 020 Dartrix"]],
  ["hob0247", ["HOB 247 The One Ring"]], ["hob 0247", ["HOB 247 The One Ring"]], ["hob247", ["HOB 247 The One Ring"]],
  ["MEW199/165", ["MEW 199 Charizard ex"]], ["MEW 199/165", ["MEW 199 Charizard ex"]], ["199 / 165", ["MEW 199 Charizard ex"]], ["MEW37", ["MEW 037 Vulpix"]],
  ["011/025", ["UPR 11 Popplio", "CEL 11 Mew"]], ["tg06/tg30", ["LOR:TG TG06 Chandelure"]], ["TG06 / TG30", ["LOR:TG TG06 Chandelure"]],
  ["SWSH20", ["SVP SWSH020 Pikachu"]], ["swsh020", ["SVP SWSH020 Pikachu"]], ["H1", ["AQ H01 Ampharos", "SK H01 Alakazam"]], ["xy150a", ["XYP XY150a Yveltal EX"]],
  ["10e165/383", ["10E 165 Wear // Tear"]], ["012/091", ["PAF 012 Entei"]], ["012/91", ["PAF 012 Entei"]], ["12/91", ["PAF 012 Entei"]], ["7ed 35★", ["7ED 35★ Serra Angel"]],
  // only digits are never in a total, in the code of an expansion, nor where two numbers touch
  ["116", ["LOR 116 Drapion", "FIN 116 Lightning Bolt"]], ["151 mew", ["MEW 151 Mew ex"]], ["10 kaldheim", []],
  // nothing is a mistake
  ["(mew37", []], ["%", ["UPR 24 Fifty%_Off\\"]], ["_off\\", ["UPR 24 Fifty%_Off\\"]], ["nobody has this", []],
  ["mrd 005", ["MRD-005 Kojikocy", "MRD 5 Blinding Beam"]], // of two games
])("%s", async (query, expected) => expect(await search(query)).toEqual(expected));

test("only zeros, a lone slash or a text without words never fail", async () => {
  for (const query of ["00", "000", "0/0", "/", "//", "5/", "/5", "a/", "★", "\\", "[a", "mew(37", "a".repeat(100)]) await search(query);
  const all = await cards(sql`true`);
  for (const query of ["-", "", " - "]) expect(await search(query)).toEqual(all); // a list hides nothing. The catalogue does not ask
});

test("in a collection that completes an expansion its code and its name find only the cards that are called so", async () => {
  const inMew = (query: string) => cards(found(query, { oneSet: "MEW" }), "sv03.5");
  expect(await inMew("mew")).toEqual(["MEW 151 Mew ex", "MEW 165 Mew", "MEW 193 Mew ex", "MEW 205 Mew ex"]);
  expect(await inMew("mew ex")).toEqual(["MEW 151 Mew ex", "MEW 193 Mew ex", "MEW 205 Mew ex"]);
  expect(await inMew("ex")).toHaveLength(5);
  expect(await inMew("MEW 199/165")).toEqual(["MEW 199 Charizard ex"]);
  expect(await inMew("mew 37")).toEqual(["MEW 037 Vulpix"]);
  expect(await inMew("165")).toEqual(["MEW 165 Mew"]);
  // one without a code
  expect(await cards(found("island", { oneSet: null }), "fin")).toHaveLength(2);
  expect(await cards(found("fin", { oneSet: "fin" }), "fin")).toEqual([]);
});

test("with another text a word can be there too", async () => {
  expect(await search("crystal revenge")).toEqual([]);
  expect(await cards(found("crystal revenge ash", { extra: sql`s.details` }))).toHaveLength(2);
  expect(await cards(found("battles ash", { extra: sql`(SELECT catalog.plain(${setWords("e")}))` }))).toHaveLength(2);
});

test("an expansion is found by its code, its names in both languages and its series, and a name by all its words", async () => {
  const sets = async (query: string) =>
    (await sql<{ slug: string }>`SELECT s.slug FROM catalog.card_set s WHERE ${hasWords(setWords("s"), query)} ORDER BY s.released_on, s.slug`.execute(db)).rows.map(({ slug }) => slug);
  expect(await sets("set base")).toEqual(["base1", "ecard1"]);
  expect(await sets("LDD")).toEqual(["legend-of-blue-eyes-white-dragon"]);
  expect(await sets("origine perduta")).toEqual(["swsh11"]);
  expect(await sets("e-card skyridge")).toEqual(["ecard3"]);
  expect(await sets("100%")).toEqual([]);
  const name = async (text: string, query: string) => (await sql<{ yes: boolean }>`SELECT ${hasWords(sql`${text}::text`, query)} AS yes`.execute(db)).rows[0]!.yes;
  expect(await name("I miei draghi", "DRAGHI miei")).toBe(true);
  expect(await name("I miei draghi", "draghi tuoi")).toBe(false);
  expect(await name("Città d'oro", "citta doro")).toBe(true);
  expect(await name("Città d'oro", "-")).toBe(true);
});

test("a whole code, without counting the zeros in front of its number", () => {
  const same = (query: string, code: string) => new RegExp(wholeCode(query) ?? "nothing").test(`\r${code}\r`);
  expect(same("PAL 1", "pal001")).toBe(true);
  expect(same("PAL 1", "pal011")).toBe(false);
  expect(same("4/102", "4/102")).toBe(true);
  expect(same("004/102", "4/102")).toBe(true);
  expect(same("4/102", "44/102")).toBe(false);
  expect(same("MEW199/165", "mew199")).toBe(true);
  expect(same("5", "005")).toBe(true);
  expect(same("XY150a", "xy150a")).toBe(true);
  expect(same("SR03-ENTKN", "sr03entkn")).toBe(true);
  expect(same("SV2 1", "sv2001")).toBe(true);
  expect(["LOB", "", "-", "drago"].map(wholeCode)).toEqual([null, null, null, null]);
});

test("the browser and the database make the same plain text of every name", async () => {
  const { rows } = await sql<{ text: string; plain: string }>`
    SELECT text, catalog.plain(text) AS plain
      FROM (SELECT name AS text FROM catalog.card UNION SELECT name FROM catalog.card_i18n UNION SELECT name FROM catalog.card_set UNION SELECT name FROM catalog.card_set_i18n
            UNION SELECT collector_number FROM catalog.printing UNION SELECT unnest(${["ÀÉÎÕÜ ñ ç ß Æ œ", "İstanbul", "Ｆｕｌｌ", "カイリュー", "ポケモン ガ", "한국어", "A/B/C 1/2 x/3", "D/D/D//D",
              "l’avò", "Ǆ ǅ Ω Å", "a\u0301b", "½ ² ★ δ ♀"]}::text[])) t`.execute(db);
  expect(rows.length).toBeGreaterThan(100);
  for (const { text, plain: written } of rows) expect(plain(text)).toBe(written);
});

// ---------- the lines that the search reads ----------

test("a new name is found after the next import, a second refresh changes nothing, and only the jobs can ask for one", async () => {
  await asOwner(async (owner) => {
    const refresh = async () => (await owner.query<{ lines: number }>("SELECT catalog.refresh_search() AS lines")).rows[0]!.lines;
    expect(await refresh()).toBe(0);
    await owner.query("UPDATE catalog.card SET name = 'Kojikocy the Renamed' WHERE name = 'Kojikocy'");
    expect(await search("renamed")).toEqual([]);
    expect(await refresh()).toBe(1);
    expect(await search("renamed")).toEqual(["MRD-005 Kojikocy the Renamed"]);
    expect(await refresh()).toBe(0);
  });
  await expect(sql`SELECT catalog.refresh_search()`.execute(db)).rejects.toThrow("permission denied");
  await expect(sql`DELETE FROM catalog.printing_search`.execute(db)).rejects.toThrow("permission denied");
  const jobs = await connect(addressOf(new URL(process.env.DATABASE_URL!).pathname.slice(1), "jobs"));
  expect((await jobs.query("SELECT catalog.refresh_search() AS lines").finally(() => jobs.end())).rows).toEqual([{ lines: 0 }]);
});

test("a card that nobody can register is not in the search, and every rarity has its tier", async () => {
  expect(await search("without")).toEqual([]);
  const { rows } = await sql<{ name: string; tier: number }>`SELECT DISTINCT name, sort_order AS tier FROM catalog.rarity WHERE name IN ('Common', 'Super Rare', 'Quarter Century Secret Rare', 'Mythic', 'Hyper rare')`.execute(db);
  expect(Object.fromEntries(rows.map(({ name, tier }) => [name, tier]))).toEqual({ Common: 1, "Super Rare": 3, "Quarter Century Secret Rare": 5, Mythic: 4, "Hyper rare": 5 });
  expect((await sql`SELECT 1 FROM catalog.rarity WHERE sort_order IS NULL`.execute(db)).rows).toEqual([]);
});
