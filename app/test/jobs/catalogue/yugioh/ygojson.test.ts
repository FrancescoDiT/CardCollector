// The Italian data of YGOJSON, on a small catalogue (WU-09, steps 2 to 6).
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { importYgojson } from "@/jobs/catalogue/yugioh/italian/ygojson.ts";
import { alone } from "@/jobs/context.ts";
import { db, sql } from "@/server/db.ts";
import { withoutCards } from "../../../server/cards.ts";
import { everything } from "../everything.ts";
import { answer, importAnswers, printings, running } from "./answers.ts";
import { zip } from "./zip.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
afterAll(() => vi.unstubAllGlobals());

const LOB = "Legend of Blue Eyes White Dragon";
const AGAIN = "Legend of Blue Eyes White Dragon (25th Anniversary Edition)";
const en = (prefix?: string) => ({ language: "en", prefix });
const it = (prefix?: string, date?: string) => ({ language: "it", prefix, date });
let count = 0;
const set = (page: string, name: object, locales: object, contents: object[]) => ({ id: `set-${++count}`, name: { en: LOB, ...name }, externalIDs: { yugipedia: { name: page, id: 1000 + count } }, locales, contents });
const list = (locale: string, cards: [id: string, suffix: string | undefined, rarity: string][], editions?: string[]) => ({ locales: [locale], editions, cards: cards.map(([id, suffix, rarity]) => ({ id, suffix, rarity })) });

const FILES = [
  set(LOB, { it: "La Leggenda" }, { na: en("LOB-"), eu: en("LOB-E"), en: en("LOB-EN"), it: it("LDD-I", "2003-09-12") }, [
    list("na", [["magician", "005", "ultra"]], ["1st", "unlimited"]), list("en", [["magician", "005", "ultra"]], ["unlimited"]), list("eu", [["magician", "003", "ultra"]], ["limited"]),
    list("it", [["magician", "003", "ultra"], ["nobody", "104", "ultra"]], ["1st", "unlimited"]),
  ]),
  set(AGAIN, { it: "La Leggenda" }, { en: en("LOB-EN"), it: it("LOB-IT", "2023-04") }, [list("en", [["magician", "005", "ultra"], ["not-there", "006", "ultra"]]), list("it", [["magician", "005", "ultra"], ["not-there", "006", "ultra"]])]),
  // the whole code is in the suffix, and in the second one the letters in common are not a prefix
  set("Battle of Chaos", { it: "Battaglia" }, { en: en(), it: it() }, [list("en", [["a", "BACH-EN001", "ultra"], ["b", "BACH-EN001", "25thsecret"]]), list("it", [["a", "BACH-IT001", "ultra"], ["b", "BACH-IT001", "25thsecret"]], ["limited", "new"])]),
  set("Starter", { it: "Iniziale" }, { en: en("STAS-EN"), it: it("STA") }, [
    list("en", [["a", "001", "starfoil"], ["b", "002", "common"], ["c", "003", "gold"], ["d", "004", "common"], ["e", "004", "common"]]),
    list("it", [["a", "S-IT001", "starfoil"], ["b", undefined, "common"], ["c", "S-IT003", "gold"], ["d", "S-IT004", "common"], ["e", "S-IT005", "common"]]),
  ]),
  set("No Name", {}, { en: en("NON-EN"), it: it("NON-IT") }, [list("en", [["a", "001", "common"]]), list("it", [["a", "001", "common"]])]),
  set("Not Out", { it: "Non uscito" }, { en: en("NOT-EN"), it: it("NOT-IT", "2026-05-01") }, [list("en", [["a", "001", "common"]], ["1st"]), list("it", [["a", "001", "common"]])]),
  set("Only in English", {}, { en: en("ENG-") }, [list("en", [["a", "001", "super"]], ["1st"]), list("en", [["a", "001", "super"]], ["limited"])]),
  set("Of Other Sets", {}, { en: en() }, [list("en", [["a", "NON-EN001", "common"], ["b", "LOB-EN005", "ultra"]], ["limited"])]), // the first code is of one set, the second of two
  set("Unknown", { it: "Ignoto" }, { it: it("UNK-IT") }, [list("it", [["a", "001", "common"]])]),
  set("Only in Japan", {}, { jp: { language: "ja" } }, []),
];
const archive = (files: object[] = FILES) => zip({ "sets.json": "[]", "meta.json": `{"lastYugipediaRead":"2026-04-07T02:49:27.387016"}`, "sets/": "", ...Object.fromEntries(files.map((file, i) => [`sets/${i}.json`, JSON.stringify(file)])), "cards/1.json": "no" });
const CATALOGUE = {
  sets: [[LOB, "2002-03-08"], [AGAIN, "2023-04-20"], ["Battle of Chaos"], ["Starter"], ["No Name", "2026-04-07"], ["Not Out", "2026-05-01"], ["Only in English"]].map(([set_name, tcg_date]) => ({ set_name: set_name!, set_code: "SET", num_of_cards: 1, tcg_date })),
  cards: [
    { id: 1, name: "Dark Magician", printings: [[LOB, "LOB-005", "Ultra Rare"], [LOB, "LOB-E003", "Ultra Rare"], [LOB, "LOB-EN005", "Ultra Rare"], [AGAIN, "LOB-EN005", "Ultra Rare"]] as [string, string, string][] },
    { id: 2, name: "Other", printings: [
      ["Battle of Chaos", "BACH-EN001", "Ultra Rare"], ["Battle of Chaos", "BACH-EN001", "Quarter Century Secret Rare"], ["Starter", "STAS-EN001", "Starfoil"], ["Starter", "STAS-EN001", "Starfoil Rare"],
      ["Starter", "STAS-EN002", "Common"], ["Starter", "STAS-EN003", "Rare"], ["Starter", "STAS-EN004", "Common"], ["No Name", "NON-EN001", "Common"], ["Not Out", "NOT-EN001", "Common"],
      ["Only in English", "ENG-001", "Rare"], ["Only in English", "ENG-001", "Super Rare"]] as [string, string, string][] },
  ],
};

const log = async () => (await sql<{ job: string; status: string; error: string | null; stats: Record<string, unknown>; version: string }>`
  SELECT job, status, error, stats, source_version AS version FROM ingest.sync_run JOIN ingest.source USING (source_id) WHERE code = 'ygojson' AND finished_at IS NOT NULL ORDER BY sync_run_id`.execute(db)).rows;
const run = () => alone(running, importYgojson);

beforeEach(async () => {
  await withoutCards();
  await importAnswers(CATALOGUE);
  await rm(join(process.env.DATA_DIR!, "sources", "ygojson"), { recursive: true, force: true });
});

test("reads the codes that are printed and the editions of every version, and writes nothing when it is not sure", async () => {
  const asked = answer({ "/individual.zip": archive() });
  await run();
  const of = (set: string) => async () => (await printings()).filter((one) => one.set === set).map(({ code, rarity, itCode, versions }) => [code, rarity, itCode, versions.join(" ")]);
  expect(await of("legend-of-blue-eyes-white-dragon")()).toEqual([["LOB-005", "Ultra Rare", null, "first none unlimited"], ["LOB-E003", "Ultra Rare", "LDD-I003", "first limited none unlimited"], ["LOB-EN005", "Ultra Rare", null, "none unlimited"]]);
  expect(await of("legend-of-blue-eyes-white-dragon-25th-anniversary-edition")()).toEqual([["LOB-EN005", "Ultra Rare", "LOB-IT005", "none"]]);
  expect(await of("battle-of-chaos")()).toEqual([["BACH-EN001", "Quarter Century Secret Rare", "BACH-IT001", "limited none"], ["BACH-EN001", "Ultra Rare", "BACH-IT001", "limited none"]]);
  // the only printing of a code is right also with another word for its rarity
  expect(await of("starter")()).toEqual([["STAS-EN001", "Starfoil", null, "none"], ["STAS-EN001", "Starfoil Rare", null, "none"], ["STAS-EN002", "Common", null, "none"], ["STAS-EN003", "Rare", "STAS-IT003", "none"], ["STAS-EN004", "Common", null, "none"]]);
  expect(await of("no-name")()).toEqual([["NON-EN001", "Common", "NON-IT001", "limited none"]]);
  expect(await of("not-out")()).toEqual([["NOT-EN001", "Common", null, "first none"]]);
  expect(await of("only-in-english")()).toEqual([["ENG-001", "Rare", null, "first limited none"], ["ENG-001", "Super Rare", null, "first limited none"]]);

  const { rows: names } = await sql`SELECT s.slug, i.name, i.local_code AS prefix, i.released_on AS day, s.released_on AS first FROM catalog.card_set_i18n i JOIN catalog.card_set s USING (set_id) ORDER BY slug COLLATE "C"`.execute(db);
  expect(names).toEqual([
    { slug: "battle-of-chaos", name: "Battaglia", prefix: null, day: null, first: null },
    { slug: "legend-of-blue-eyes-white-dragon", name: "La Leggenda", prefix: "LDD-I", day: "2003-09-12", first: "2002-03-08" },
    { slug: "legend-of-blue-eyes-white-dragon-25th-anniversary-edition", name: "La Leggenda", prefix: "LOB-IT", day: null, first: "2023-04-20" },
    { slug: "not-out", name: "Non uscito", prefix: "NOT-IT", day: "2026-05-01", first: "2026-05-01" },
    { slug: "starter", name: "Iniziale", prefix: null, day: null, first: null },
  ]);
  const { rows: refs } = await sql`SELECT source.code, external_id AS id FROM catalog.set_ref JOIN ingest.source USING (source_id) JOIN catalog.card_set USING (set_id) WHERE slug = 'legend-of-blue-eyes-white-dragon' ORDER BY 1`.execute(db);
  expect(refs).toEqual([{ code: "ygojson", id: "set-1" }, { code: "yugipedia", id: "1001" }]);

  expect(await log()).toMatchObject([
    { job: "sets", status: "ok", version: "2026-04-07", stats: { italian_sets: 7, linked: 6, not_linked: ["Unknown"], without_italian_name: ["No Name"], written: 5 } },
    { job: "cards", status: "ok", version: "2026-04-07", stats: {
      printings: 6, codes_written: 6, editions_added: 14, not_out: ["Not Out"], search: expect.any(Number),
      not_linked: {
        "not in an English version": [`${LOB}: LDD-I104 ultra`], "the English code is not in the set": [`${AGAIN}: LOB-IT006 ultra (LOB-EN006)`], "more than one printing": ["Starter: STAS-IT001 starfoil"],
        "no Italian code": ["Starter: STAS-EN002 common"], "two codes for one printing": ["Starter: STAS-IT004 common", "Starter: STAS-IT005 common"], "the set is not linked": ["Unknown: UNK-IT001 common"],
      } } },
  ]);

  // Again, from the archive that is there, and then the catalogue: nothing changes.
  const before = await everything();
  await run();
  await importAnswers(CATALOGUE);
  expect(await everything()).toEqual(before);
  expect(asked).toEqual(["https://github.com/iconmaster5326/YGOJSON/releases/download/v1/individual.zip"]);
});

test("an error leaves two rows with the reason, and nothing else", async () => {
  const before = await everything();
  const broken = archive();
  broken[broken.indexOf(`"id":"set-2"`) + 6]! ^= 1; // the second set is not compressed
  for (const [file, error] of [[broken, "is broken in the ZIP file"], [archive().subarray(0, 900), "not a whole ZIP file"], [archive([]), "no day or no Italian set"], [undefined, "answered 404"]] as const) {
    await rm(join(process.env.DATA_DIR!, "sources", "ygojson"), { recursive: true, force: true });
    await mkdir(join(process.env.DATA_DIR!, "sources", "ygojson"), { recursive: true });
    if (file) await writeFile(join(process.env.DATA_DIR!, "sources", "ygojson", "individual.zip"), file);
    else answer({});
    let failed = false;
    await alone(running, async (context) => {
      await importYgojson(context);
      failed = context.failed;
    });
    expect([failed, (await log()).slice(-2)]).toMatchObject([true, [{ job: "sets", status: "failed", error: expect.stringContaining(error) }, { job: "cards", status: "failed", error: expect.stringContaining(error) }]]);
  }
  expect(await everything()).toEqual(before);
});
