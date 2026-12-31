// What the daily work does with the catalogues once they are there: it finds the new sets, and reads the cards only when they are due (WU-10).
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { magicCatalogue } from "@/jobs/catalogue/magic/import.ts";
import { pokemonCatalogue } from "@/jobs/catalogue/pokemon/import.ts";
import { readYugioh, yugiohCatalogue } from "@/jobs/catalogue/yugioh/import.ts";
import { alone } from "@/jobs/context.ts";
import { pass } from "@/jobs/schedule.ts";
import { db, sql } from "@/server/db.ts";
import { withoutCards } from "../../server/cards.ts";
import { day } from "../prices/saved.ts";
import { everything } from "./everything.ts";
import * as magic from "./magic/answers.ts";
import * as pokemon from "./pokemon/answers.ts";
import * as yugioh from "./yugioh/answers.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
const network = globalThis.fetch;
beforeEach(async () => {
  await withoutCards();
  vi.stubGlobal("fetch", network);
});
afterAll(() => vi.unstubAllGlobals());

/** Moves the log to the past, as if this time had gone by. */
const wait = (time: string) => sql`UPDATE ingest.sync_run SET started_at = started_at - ${time}::interval, finished_at = finished_at - ${time}::interval`.execute(db);
const sets = async () => (await sql<{ name: string; day: string | null; seen: string; at: string }>`
  SELECT name, released_on::text AS day, first_seen_at::text AS seen, updated_at::text AS at FROM catalog.card_set ORDER BY name`.execute(db)).rows;
const names = async () => (await sets()).map(({ name }) => name);
/** The rows of the log since the last call, as "cards ok". */
const log = async () => {
  const { rows } = await sql<{ line: string }>`WITH told AS (UPDATE ingest.sync_run SET stats = stats || '{"told": true}' WHERE NOT stats ? 'told' RETURNING sync_run_id, job, status)
    SELECT job || ' ' || status AS line FROM told ORDER BY sync_run_id`.execute(db);
  return rows.map(({ line }) => line);
};

// ---------- Yu-Gi-Oh! ----------

const set = (name: string, tcg_date = "2020-01-01") => ({ set_name: name, set_code: "SET", num_of_cards: 1, tcg_date });
const yugiohCards = [{ id: 1, name: "One", it: "Uno", printings: [["Alpha", "ALP-1", "Rare"]] as [string, string, string][] }];
async function checkYugioh(version: string, listed = [set("Alpha")], more = {}): Promise<string[]> {
  const asked = yugioh.answer({ ...yugioh.ygoprodeckAnswers({ sets: listed, cards: yugiohCards }, version), ...more });
  await alone(yugioh.running, (context) => readYugioh(context, yugioh.quick()));
  return asked.map((address) => /\w+\.php/.exec(address)![0]);
}
const EVERYTHING = ["checkDBVer.php", "cardsets.php", "cardinfo.php", "cardinfo.php"];

test("Yu-Gi-Oh!: the same version asks for nothing, and another one brings the new set with its future date", async () => {
  expect(await checkYugioh("1")).toEqual(EVERYTHING);
  const before = await everything();
  const [first] = await sets();
  await wait("1 day");
  await log();
  expect(await checkYugioh("1", [set("Alpha"), set("Beta")])).toEqual(["checkDBVer.php"]);
  expect([await log(), await everything()]).toEqual([["sets ok"], before]);

  expect(await checkYugioh("2", [set("Alpha"), set("Immortal Phoenix", day(-34))])).toEqual(EVERYTHING);
  expect(await sets()).toMatchObject([first, { name: "Immortal Phoenix", day: day(-34) }]);
});

test("Yu-Gi-Oh!: a version is read once more after two days, because the answers can be old", async () => {
  await checkYugioh("1");
  await wait("47 hours");
  expect(await checkYugioh("1")).toEqual(["checkDBVer.php"]);
  await wait("1 hour");
  expect(await checkYugioh("1", [set("Alpha")], { "/cardinfo.php?misc=yes": undefined })).toContain("cardinfo.php"); // it fails, so it is still due
  expect(await checkYugioh("1", [set("Alpha"), set("Beta")])).toEqual(EVERYTHING);
  expect(await names()).toEqual(["Alpha", "Beta"]);
  await wait("10 days");
  expect(await checkYugioh("1")).toEqual(["checkDBVer.php"]);
});

test("Yu-Gi-Oh!: a version that failed is read again", async () => {
  await checkYugioh("1");
  await log();
  await checkYugioh("2", [set("Beta")], { "/cardinfo.php?misc=yes": undefined });
  expect([await log(), await names()]).toEqual([["sets failed", "cards failed"], ["Alpha"]]);
  expect(await checkYugioh("2", [set("Beta")])).toEqual(EVERYTHING);
  expect([await log(), await names()]).toEqual([["sets ok", "cards ok"], ["Alpha", "Beta"]]);
});

// ---------- Pokémon ----------

const small = (id: string, more: Partial<pokemon.Set> = {}, count = 1): pokemon.Set =>
  ({ id, name: `Set ${id}`, it: `Serie ${id}`, releaseDate: "2020-01-01", cards: Array.from({ length: count }, (_, i) => ({ id: `${id}-${i + 1}`, name: `Card ${i}`, it: { name: `Carta ${i}` } })), ...more });
const DIGITAL = small("A1", { serie: { id: "tcgp", name: "Pocket" } });
/** One day of Pokémon. Answers with the sets of which it has asked the cards. */
async function checkPokemon(listed: pokemon.Set[]): Promise<string[]> {
  const { asked } = await pokemon.importSets(listed);
  return [...new Set(asked.flatMap((path) => /^\/en\/cards\/(\w+)-/.exec(path)?.[1] ?? []))];
}

test("Pokémon: only the new, the changed and the recent sets, with the day of one of the old ones", async () => {
  const old = [small("a"), small("b"), small("c", { it: undefined }), DIGITAL];
  expect(await checkPokemon(old)).toEqual(["a", "b", "c"]);
  await log();
  expect(await checkPokemon(old)).toEqual([]); // the same day
  expect(await log()).toEqual(["sets ok"]);
  const before = await sets();

  await wait("1 day");
  expect(await checkPokemon(old)).toEqual(["a"]);
  await wait("1 day");
  const later = [small("a"), small("b", {}, 2), small("c"), small("new", { releaseDate: day(3) }), DIGITAL];
  expect(await checkPokemon(later)).toEqual(["b", "c", "new"]);
  expect(await names()).toEqual(["Set a", "Set b", "Set c", "Set new"]); // never the digital one
  expect((await sets()).filter(({ seen }, i) => before[i] && before[i].seen !== seen)).toEqual([]);

  await wait("1 day");
  expect(await checkPokemon(later)).toEqual(["new", "a"]);
  await wait("45 days");
  await sql`UPDATE catalog.card_set SET released_on = released_on - 45 WHERE name = 'Set new'`.execute(db);
  expect(await checkPokemon(later.map((one) => (one.id === "new" ? { ...one, releaseDate: day(48) } : one)))).toEqual(["b"]); // not recent any more
});

test("Pokémon: a recent set read again gets what was missing, without a second row", async () => {
  const early = small("new", { releaseDate: day(1), it: undefined, cards: [{ id: "new-1", name: "Card", variants_detailed: [{ type: "normal", size: "standard", variantId: "v" }] }] });
  await checkPokemon([early]);
  await wait("1 day");
  await checkPokemon([small("new", { releaseDate: day(1), cards: [{ id: "new-1", name: "Card", it: { name: "Carta" }, variants_detailed: [{ type: "normal", size: "standard", variantId: "v", thirdParty: { cardmarket: 7 } }] }] })]);
  const { rows } = await sql`
    SELECT s.name, i.name AS it, (SELECT count(*)::int FROM catalog.printing) AS printings, (SELECT name FROM catalog.card_i18n WHERE lang_code = 'it') AS card, (SELECT external_id FROM market.product_ref) AS product
      FROM catalog.card_set s JOIN catalog.card_set_i18n i USING (set_id)`.execute(db);
  expect(rows).toEqual([{ name: "Set new", it: "Serie new", printings: 1, card: "Carta", product: "7" }]);
});

test("Pokémon: a set that cannot be read is found again, and the day after the recent ones are read again too", async () => {
  const recent = { releaseDate: day(3) };
  const broken = small("new", { ...recent, cards: [{ id: "new-1", name: null as unknown as string }] });
  await checkPokemon([small("a", recent)]);
  await wait("1 day");
  await log();
  expect(await checkPokemon([small("a", recent), broken])).toEqual(["new", "a"]);
  expect([await log(), await names()]).toEqual([["sets ok", "cards failed"], ["Set a"]]);
  expect(await checkPokemon([small("a", recent), broken])).toEqual(["new"]);
  await wait("1 day");
  expect(await checkPokemon([small("a", recent), small("new", recent)])).toEqual(["new", "a"]);
  expect(await names()).toEqual(["Set a", "Set new"]);
});

test("Pokémon: the sets that a person asks for are read whenever, and their row is good once the first import is over", async () => {
  await checkPokemon([small("a"), small("b")]);
  await log();
  const { asked } = await pokemon.importSets(pokemon.source.sets, ["b"]);
  expect([asked.includes("/en/cards/b-1"), await log()]).toEqual([true, ["sets ok", "cards ok"]]);
});

// ---------- Magic ----------

/** One day of Magic. The helper lets a week go by before each import, so here it is taken back. */
async function checkMagic(answers: magic.Answers) {
  await wait("-7 days");
  await magic.importAnswers(answers);
  return log();
}

test("Magic: the sets every day, the cards once a week and when a set is out", async () => {
  const rows = [magic.row("aaa", "1", "One"), magic.row("bbb", "1", "Two")];
  const [aaa, bbb, digital] = [magic.set("aaa"), magic.set("bbb", { released_at: day(-2) }), magic.set("ddd", { digital: true })];
  expect(await checkMagic({ sets: [aaa], rows: rows.slice(0, 1) })).toEqual(["sets ok", "migrations ok", "cards ok"]);
  const [first] = await sets();

  await wait("1 day");
  expect(await checkMagic({ sets: [aaa, bbb, digital], rows })).toEqual(["sets ok", "migrations ok"]);
  expect(await sets()).toMatchObject([first, { name: "Set bbb", day: day(-2) }]); // announced, and never the digital one
  const before = await everything();
  expect(await checkMagic({ sets: [aaa, bbb, digital], rows })).toEqual(["sets ok", "migrations ok"]);
  expect(await everything()).toEqual(before);

  // The set is out today, and the last reading is of yesterday.
  const out = { ...bbb, released_at: day(0) };
  expect(await checkMagic({ sets: [aaa, out], rows })).toEqual(["sets ok", "migrations ok", "cards ok"]);
  expect((await magic.printings()).map(({ at }) => at)).toEqual(["aaa 1", "bbb 1"]);
  expect(await checkMagic({ sets: [aaa, out], rows })).toEqual(["sets ok", "migrations ok"]);

  await wait("6 days");
  out.released_at = day(20);
  expect(await checkMagic({ sets: [aaa, out], rows })).toEqual(["sets ok", "migrations ok"]);
  await wait("1 day");
  expect(await checkMagic({ sets: [aaa, out], rows: [] })).toEqual(["sets ok", "migrations ok", "cards failed"]);
  expect(await checkMagic({ sets: [aaa, out], rows })).toEqual(["sets ok", "migrations ok", "cards ok"]); // due until it has ended well
});

test("Magic: a failure of the merges does not stop the cards that are due, and does not start the others", async () => {
  const answers = { rows: [magic.row("aaa", "1", "One")] };
  await checkMagic(answers);
  await wait("1 day");
  expect(await checkMagic({ ...answers, migrations: null })).toEqual(["sets ok", "migrations failed"]);
});

// ---------- the three of them ----------

test("with a source that does not answer the other two are read, each game has its row, and the future sets are in the query of the calendar", async () => {
  await checkYugioh("1");
  vi.stubGlobal("fetch", network);
  await checkPokemon([small("a")]);
  await magic.importAnswers({ rows: [magic.row("aaa", "1", "One")] });
  await wait("1 day");
  await log();

  yugioh.answer(yugioh.ygoprodeckAnswers({ sets: [set("Alpha"), set("Maze of Machines", day(-80))], cards: yugiohCards }, "2"));
  const ofYugioh = globalThis.fetch;
  vi.stubGlobal("fetch", (address: string, options?: RequestInit) => (address.startsWith("http://127.0.0.1") ? network(address, options) : ofYugioh(address, options))); // Scryfall answers 404
  Object.assign(pokemon.source, { sets: [small("a"), small("new", { releaseDate: day(1) })] });
  let failed = false;
  await alone(magic.running, async (context) => {
    await pass(context, { "sets scryfall": magicCatalogue, "sets tcgdex": (one, words) => pokemonCatalogue(one, words, 1000), "sets ygoprodeck": yugiohCatalogue }, false);
    failed = context.failed;
  });
  expect(failed).toBe(true);
  const { rows } = await sql`
    SELECT s.code, r.status FROM ingest.sync_run r JOIN ingest.source s USING (source_id) WHERE r.job = 'sets' AND NOT r.stats ? 'told' ORDER BY r.sync_run_id`.execute(db);
  expect(rows).toEqual([{ code: "ygoprodeck", status: "ok" }, { code: "tcgdex", status: "ok" }, { code: "scryfall", status: "failed" }]);
  expect(await names()).toEqual(["Alpha", "Maze of Machines", "Set a", "Set aaa", "Set new"]);

  // "Upcoming and recent sets" of 04
  const { rows: calendar } = await sql`
    SELECT s.name, s.released_on::text AS day FROM catalog.card_set s WHERE NOT s.is_digital AND s.released_on >= current_date - 30 ORDER BY s.released_on`.execute(db);
  expect(calendar).toEqual([{ name: "Set new", day: day(1) }, { name: "Maze of Machines", day: day(-80) }]);
});
