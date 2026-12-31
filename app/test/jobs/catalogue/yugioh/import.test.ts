// The catalogue of YGOPRODeck, from its answers to the database (WU-06).
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { yugiohCatalogue } from "@/jobs/catalogue/yugioh/import.ts";
import { alone } from "@/jobs/context.ts";
import { db, sql } from "@/server/db.ts";
import { withoutCards } from "../../../server/cards.ts";
import { everything } from "../everything.ts";
import { answer, importAnswers, own, owned, printings, running, ygoprodeckAnswers, type Source } from "./answers.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
beforeEach(withoutCards);
afterAll(() => vi.unstubAllGlobals());

const LOB = "Legend of Blue Eyes White Dragon";
const cards = async () =>
  (await sql<{ name: string; ref: string[]; attributes: Record<string, unknown> }>`
    SELECT name, attributes, ARRAY(SELECT external_id FROM catalog.card_ref r WHERE r.card_id = c.card_id ORDER BY 1) AS ref FROM catalog.card c ORDER BY name`.execute(db)).rows;

const FIRST: Source = {
  sets: [
    { set_name: LOB, set_code: "LOB", num_of_cards: 355, tcg_date: "2002-03-08", set_image: "https://example.com/LOB.jpg" },
    { set_name: "Legendary 5D&apos;s Decks", set_code: "JUMP", num_of_cards: 1 },
    { set_name: "Jump Promos", set_code: "JUMP", num_of_cards: 1, tcg_date: "0000-00-00" },
  ],
  cards: [
    { id: 46986420, itId: 46986414, name: "Dark Magician", it: "Mago Nero", konami: 4041, images: [46986420, 46986414], printings: [[LOB, "LOB-005", "Ultra Rare"], [LOB, "LOB-E003", "Ultra Rare"]] },
    { id: 9791914, name: "Celtic Guardian", it: "Guardiano", konami: 4042, printings: [[LOB, "LOB-005", "PLatinum Secret Rare"], ["Legendary 5D&apos;s Decks", "L5D-1", "New"], ["Legendary 5D&apos;s Decks", "L5D-1", ""]], more: { linkval: 2, atk: -1, archetype: "" } },
    { id: 21770261, name: "Token &amp; Friend", frame: "token", printings: [["Never Listed", "NVL-1", "Common"]] },
    { id: 101201056, name: "Not Out Yet" },
  ],
  italian: [{ id: 9999, name: "Nessuno", name_en: "Nobody", desc: "" }, { id: 21770261, name: "Sbagliato", name_en: "Somebody Else", desc: "" }],
};

test("every field goes in its place", async () => {
  const { cards: run, sets } = await importAnswers(FIRST);
  expect([run.status, sets.status]).toEqual(["ok", "ok"]);
  expect(run.stats).toMatchObject({
    read: { sets: 3, cards: 4, printings: 6, italian_texts: 4 }, cards_added: 4, printings_added: 5, not_a_rarity: { New: 1, "": 1 }, rarities_added: ["Ultra Rare", "Platinum Secret Rare", "unknown", "Common"],
    italian_written: 3, italian_without_card: ["00009999 Nessuno"], search: 5,
  });
  expect(sets.stats).toEqual({ sets_added: 4, sets_changed: 0, different_counts: { [LOB]: { source: 355, loaded: 2 }, "Jump Promos": { source: 1, loaded: 0 } } });

  const { rows } = await sql`SELECT slug, code, name, region, card_count AS count, released_on AS day, logo_url AS logo FROM catalog.card_set ORDER BY slug COLLATE "C"`.execute(db);
  expect(rows).toEqual([
    { slug: "jump-promos", code: "JUMP", name: "Jump Promos", region: "intl", count: 1, day: null, logo: null },
    { slug: "legend-of-blue-eyes-white-dragon", code: "LOB", name: LOB, region: "intl", count: 355, day: "2002-03-08", logo: "https://example.com/LOB.jpg" },
    { slug: "legendary-5d-s-decks", code: "JUMP", name: "Legendary 5D's Decks", region: "intl", count: 1, day: null, logo: null },
    { slug: "never-listed", code: null, name: "Never Listed", region: "intl", count: null, day: null, logo: null },
  ]);
  // The id is a passcode only when there is one picture, and never for a token or a temporary id.
  expect(await cards()).toEqual([
    { name: "Celtic Guardian", ref: ["09791914"], attributes: { passcode: "09791914", konami_id: 4042, frame: "effect", race: "Warrior", atk: -1, link: 2, images: [9791914] } },
    { name: "Dark Magician", ref: ["46986420"], attributes: { konami_id: 4041, frame: "effect", race: "Warrior", atk: 1000, images: [46986420, 46986414] } },
    { name: "Not Out Yet", ref: ["101201056"], attributes: { frame: "effect", race: "Warrior", atk: 1000, images: [101201056] } },
    { name: "Token & Friend", ref: ["21770261"], attributes: { frame: "token", race: "Warrior", atk: 1000, images: [21770261] } },
  ]);
  expect(await printings()).toMatchObject([
    { code: "L5D-1", card: "Celtic Guardian", rarity: "unknown", set: "legendary-5d-s-decks" },
    { code: "LOB-005", card: "Celtic Guardian", it: "Guardiano", rarity: "Platinum Secret Rare" },
    { code: "LOB-005", card: "Dark Magician", it: "Mago Nero", rarity: "Ultra Rare", image: "https://example.com/small/46986420.jpg", versions: ["none"], retired: false },
    { code: "LOB-E003", card: "Dark Magician", rarity: "Ultra Rare" },
    { code: "NVL-1", card: "Token & Friend", it: "Sbagliato", rarity: "Common" },
  ]);
});

test("a second import of the same answers writes nothing", async () => {
  await importAnswers(FIRST);
  const before = await everything();
  const { cards: run } = await importAnswers(FIRST);
  expect(run).toMatchObject({ status: "ok", stats: { cards_added: 0, cards_changed: 0, printings_added: 0, printings_withdrawn: 0, italian_written: 0, search: 0 } });
  expect(await everything()).toEqual(before);
});

test("a release that moves changes one set and nothing else, and a set that is not listed any more stays", async () => {
  await importAnswers(FIRST);
  const moment = async () => (await sql<{ slug: string; day: string | null; at: string }>`SELECT slug, released_on AS day, updated_at::text AS at FROM catalog.card_set ORDER BY slug COLLATE "C"`.execute(db)).rows;
  const before = await moment();
  const { sets } = await importAnswers({ ...FIRST, sets: FIRST.sets!.map((set, i) => (i === 0 ? { ...set, tcg_date: "2002-03-09" } : set)) });
  expect(sets.stats).toMatchObject({ sets_added: 0, sets_changed: 1 });
  const after = await moment();
  expect(after.filter(({ at }, i) => at !== before[i]!.at)).toMatchObject([{ slug: "legend-of-blue-eyes-white-dragon", day: "2002-03-09" }]);
});

const P = "Promos";
test("copies stay on their card when the ids move", async () => {
  await importAnswers({ cards: [
    { id: 100, name: "One", konami: 1, printings: [[P, "P-1", "Common"]] },
    { id: 200, name: "Two", konami: 2, printings: [[P, "P-2", "Common"]] },
    { id: 300, name: "Three", images: [300, 301], printings: [[P, "P-3", "Common"]] },
    { id: 101200001, name: "Early", printings: [[P, "P-4", "Common"]] },
  ] });
  for (const { printingId } of await printings()) await own(printingId);

  // One and Two exchange their ids, Three changes both the id and the way it is written, and Early is out with a new id and name.
  const later = [
    { id: 200, name: "One", konami: 1, printings: [[P, "P-1", "Common"]] },
    { id: 100, name: "Two", konami: 2, printings: [[P, "P-2", "Common"]] },
    { id: 301, name: "The Third", images: [300, 301], printings: [[P, "P-3", "Common"]] },
    { id: 400, name: "Late", konami: 4, beta: 101200001, printings: [[P, "P-4", "Common"]] },
  ] satisfies Source["cards"];
  const { cards: run } = await importAnswers({ cards: later });
  expect(run).toMatchObject({ status: "ok", stats: { cards_added: 0, printings_added: 0, printings_withdrawn: 0 } });
  const mine = [{ card: "Late", code: "P-4", copies: 2 }, { card: "One", code: "P-1", copies: 2 }, { card: "The Third", code: "P-3", copies: 2 }, { card: "Two", code: "P-2", copies: 2 }];
  expect(await owned()).toEqual(mine);
  expect((await cards()).map(({ name, ref }) => [name, ref])).toEqual([["Late", ["00000400", "101200001"]], ["One", ["00000200"]], ["The Third", ["00000300", "00000301"]], ["Two", ["00000100"]]]);

  // New cards, which stand first: one with the old id of Three, one with the id of its other picture after it has taken another, and one with the old id of Late.
  const { cards: third } = await importAnswers({ cards: [
    { id: 300, name: "New", printings: [[P, "P-5", "Common"]] },
    { id: 101200001, name: "Newer", printings: [[P, "P-6", "Common"]] },
    ...later.map((card) => (card.name === "The Third" ? { ...card, id: 302, images: [300, 301, 302] } : card)),
    { id: 301, name: "Newest", konami: 9 },
  ] });
  expect(third).toMatchObject({ status: "ok", stats: { cards_added: 3, printings_added: 2, printings_withdrawn: 0 } });
  expect(await owned()).toEqual(mine);
  expect((await cards()).filter(({ name }) => /^New|Third/.test(name)).map(({ name, ref }) => [name, ref])).toEqual([["New", ["00000300"]], ["Newer", ["101200001"]], ["Newest", ["00000301"]], ["The Third", ["00000302"]]]);
});

test("the id of an Italian text counts only with its English name", async () => {
  await importAnswers({ cards: [{ id: 1, name: "One", it: "Uno", itId: 2, printings: [[P, "P-1", "Rare"]] }, { id: 2, name: "Two", it: "Due", itId: 1 }, { id: 3, name: "Three", images: [3, 33] }], italian: [{ id: 33, name: "Tre", name_en: "Old Three", desc: "" }] });
  const { rows } = await sql`SELECT c.name, i.name AS it FROM catalog.card c JOIN catalog.card_i18n i USING (card_id) WHERE lang_code = 'it' ORDER BY 1`.execute(db);
  expect(rows).toEqual([{ name: "One", it: "Uno" }, { name: "Three", it: "Tre" }, { name: "Two", it: "Due" }]);
});

/** One card with these printings, and another one with so many that one less is not a short answer. */
const only = (list: [set: string, code: string, rarity: string][]): Source => ({
  cards: [{ id: 1, name: "One", konami: 1, printings: list }, { id: 2, name: "Filler", printings: Array.from({ length: 40 }, (_, i) => ["Filler", `F-${i}`, "Rare"]) }],
});

test("a rarity or a code that is corrected stays the printing that somebody has", async () => {
  await importAnswers(only([[P, "P-1", "New"], [P, "P-2", "Rare"], [P, "P-3", "Rare"]]));
  for (const { printingId, code } of await printings()) {
    await own(printingId);
    await sql`INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code) VALUES (${printingId}, 'it', ${`IT-${code}`})`.execute(db);
    await sql`INSERT INTO catalog.printing_variant (printing_id, edition) VALUES (${printingId}, 'first')`.execute(db);
  }
  const { cards: run } = await importAnswers(only([[P, "P-1", "Secret Rare"], [P, "P-22", "Rare"], [P, "P-3", "Rare"]]));
  expect(run.stats).toMatchObject({ printings_added: 0, printings_corrected: 2, printings_withdrawn: 0 });
  const versions = ["first", "none"];
  expect(await printings()).toMatchObject([
    { code: "P-1", rarity: "Secret Rare", itCode: "IT-P-1", versions }, { code: "P-22", rarity: "Rare", itCode: "IT-P-2", versions }, { code: "P-3", rarity: "Rare", itCode: "IT-P-3", versions },
  ]);
  expect(await owned()).toMatchObject([{ copies: 2 }, { copies: 2 }, { copies: 2 }]);
  const { rows } = await sql`SELECT printed_code AS code FROM catalog.printing_i18n WHERE lang_code = 'en' AND printed_code LIKE 'P%' ORDER BY 1`.execute(db);
  expect(rows).toEqual([{ code: "P-1" }, { code: "P-22" }, { code: "P-3" }]);
});

test("a printing that is not listed any more is withdrawn, and comes back with the list", async () => {
  const both = only([[P, "P-1", "Rare"], [P, "P-1", "Ultra Rare"], [P, "P-2", "Rare"]]);
  await importAnswers(both);
  await own((await printings())[1]!.printingId);
  const { cards: less } = await importAnswers(only([[P, "P-1", "Rare"], [P, "P-2", "Rare"]]));
  expect(less.stats).toMatchObject({ printings_added: 0, printings_corrected: 0, printings_withdrawn: 1 });
  // A rarity that arrives later is another printing: the one that was withdrawn stays as it is.
  const { cards: more } = await importAnswers(only([[P, "P-1", "Rare"], [P, "P-1", "Secret Rare"], [P, "P-2", "Rare"]]));
  expect(more.stats).toMatchObject({ printings_added: 1, printings_corrected: 0, printings_withdrawn: 0 });
  expect(await printings()).toMatchObject([{ rarity: "Rare", retired: false }, { rarity: "Secret Rare", retired: false }, { rarity: "Ultra Rare", retired: true }, { code: "P-2" }]);

  const { cards: again } = await importAnswers(both);
  expect(again.stats).toMatchObject({ printings_added: 0, printings_corrected: 0, printings_withdrawn: 1, printings_back: 1 });
  expect(await printings()).toMatchObject([{ rarity: "Rare" }, { rarity: "Secret Rare", retired: true }, { rarity: "Ultra Rare", retired: false }, { code: "P-2" }]);
  expect(await owned()).toMatchObject([{ copies: 2 }]);
});

test("two pictures that were told apart by hand stay so, and what was added by hand is not touched", async () => {
  await importAnswers(only([[P, "P-1", "Rare"]]));
  await sql`UPDATE catalog.printing SET art_key = '11' WHERE collector_number = 'P-1'`.execute(db);
  await sql`UPDATE catalog.printing_i18n SET image_small_url = 'first' WHERE printed_code = 'P-1'`.execute(db);
  const add = (code: string, art: string) => sql`
    WITH p AS (INSERT INTO catalog.printing (game_id, card_id, set_id, rarity_id, collector_number, art_key) SELECT game_id, card_id, set_id, rarity_id, ${code}, ${art} FROM catalog.printing WHERE art_key = '11' RETURNING printing_id),
         i AS (INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code, image_small_url) SELECT printing_id, 'en', ${code}, 'second' FROM p)
    INSERT INTO catalog.printing_variant (printing_id, is_manual) SELECT printing_id, true FROM p`.execute(db);
  await add("P-1", "22");
  await add("P-9", "");
  const before = await everything();
  expect((await importAnswers(only([[P, "P-1", "Rare"]]))).cards.stats).toMatchObject({ printings_added: 0, printings_withdrawn: 0 });
  expect(await everything()).toMatchObject({ ...before, "catalog.printing_search": expect.anything() });

  // The two pictures follow a correction together.
  expect((await importAnswers(only([[P, "P-1", "Ultra Rare"]]))).cards.stats).toMatchObject({ printings_added: 0, printings_corrected: 2, printings_withdrawn: 0 });
  expect(await printings()).toMatchObject([{ code: "P-1", art: "11", rarity: "Ultra Rare", image: "first" }, { code: "P-1", art: "22", rarity: "Ultra Rare", image: "second" }, { code: "P-9", rarity: "Rare", retired: false }]);
});

test("an answer that is empty or too short changes nothing", async () => {
  const many = (count: number) => ({ cards: Array.from({ length: count }, (_, i) => ({ id: i + 1, name: `Card ${i}`, it: `Carta ${i}`, printings: [[P, `P-${i}`, "Rare"]] })) }) as Source;
  await importAnswers(many(40));
  const before = await everything();
  for (const [answers, error] of [
    [{ ...ygoprodeckAnswers(many(40)), "/cardinfo.php?misc=yes": { data: [] } }, "the answer has 0 cards, the last good one had 40"],
    [{ ...ygoprodeckAnswers(many(40)), "/cardinfo.php?language=it": { error: "No card matching your query was found in the database." } }, "the answer has 0 italian texts, the last good one had 41"],
    [ygoprodeckAnswers(many(37)), "the answer has 37 cards, the last good one had 40"],
  ] as const) {
    const { cards: run, sets } = await importAnswers(answers);
    expect([run.status, run.error, sets.status, sets.error]).toEqual(["failed", error, "failed", error]);
    expect(await everything()).toEqual(before);
  }
  expect((await importAnswers(many(38))).cards.status).toBe("ok"); // the ones that failed are not the last good one
});

test("an error in the middle leaves the reason and no half of a catalogue", async () => {
  const { cards: run, sets } = await importAnswers({ cards: [...FIRST.cards, { id: 5, name: "Broken", more: { name: null } }] });
  expect(run).toMatchObject({ status: "failed", error: "the card 5 has no name" });
  expect(sets).toMatchObject({ status: "failed", error: run.error });
  expect(run.stats).toEqual({});
  expect((await sql`SELECT 1 FROM catalog.card_set UNION ALL SELECT 1 FROM catalog.card UNION ALL SELECT 1 FROM catalog.rarity`.execute(db)).rows).toEqual([]);
});

test("the part writes the version of the source in its two rows", async () => {
  const asked = answer(ygoprodeckAnswers(FIRST, "148.50"));
  await alone(running, (context) => yugiohCatalogue(context).then(() => {}));
  const { rows } = await sql`SELECT job, status, source_version AS version FROM ingest.sync_run ORDER BY sync_run_id`.execute(db);
  expect(rows).toEqual([{ job: "sets", status: "ok", version: "148.50" }, { job: "cards", status: "ok", version: "148.50" }]);
  expect(asked.map((address) => address.replace("https://db.ygoprodeck.com/api/v7", ""))).toEqual(["/checkDBVer.php", "/cardsets.php", "/cardinfo.php?misc=yes", "/cardinfo.php?language=it"]);
});
