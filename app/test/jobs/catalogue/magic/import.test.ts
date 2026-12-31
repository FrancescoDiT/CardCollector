// The catalogue of Scryfall, from its answers to the database (WU-08, steps 1 to 8 and 10).
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import { asOwner, withoutCards } from "../../../server/cards.ts";
import { mario, own } from "../../../server/help.ts";
import { forgetDays, saveDay, saveSingles } from "../../prices/saved.ts";
import { everything } from "../everything.ts";
import { copies, deleted, importAnswers, italian, merged, printings, row, set, versionId, versions } from "./answers.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
beforeEach(withoutCards);
afterAll(() => vi.unstubAllGlobals());

const texts = async (name: string) =>
  (await sql<{ lang: string; name: string; type: string | null; text: string | null }>`
    SELECT i.lang_code AS lang, i.name, i.type_line AS type, i.rules_text AS text FROM catalog.card_i18n i JOIN catalog.card c USING (card_id) WHERE c.name = ${name} ORDER BY 1`.execute(db)).rows;
const setCounts = async () => Object.fromEntries((await sql<{ code: string; count: number }>`SELECT code, card_count AS count FROM catalog.card_set`.execute(db)).rows.map(({ code, count }) => [code, count]));
const found = async (words: string) =>
  (await sql<{ at: string }>`
    SELECT s.code || ' ' || p.collector_number AS at FROM catalog.printing_search l JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set s USING (set_id)
     WHERE l.words LIKE ${`%${words}%`} ORDER BY 1`.execute(db)).rows.map(({ at }) => at);
const collectionOf = async (setCode: string, holding: string, quantity = 1) => {
  const { rows: [one] } = await sql<{ id: string }>`
    INSERT INTO portfolio.collection (user_id, game_id, name, followed_set_id) SELECT ${mario.userId}, game_id, ${crypto.randomUUID()}, set_id FROM catalog.card_set WHERE code = ${setCode} RETURNING collection_id::text AS id`.execute(db);
  await sql`INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity) VALUES (${one!.id}, ${holding}, ${quantity})`.execute(db);
  return one!.id;
};
const itemsOf = async (collection: string) => (await sql`SELECT FROM portfolio.collection_item WHERE collection_id = ${collection}`.execute(db)).rows.length;

const BORROWER = "Brazen Borrower // Petty Theft";
const faces = (italianOne: [name?: string, type?: string][] = []) => ({
  layout: "adventure", type_line: "Creature // Instant", oracle_text: undefined, mana_cost: undefined,
  card_faces: [
    { name: "Brazen Borrower", type_line: "Creature", oracle_text: "Flash", mana_cost: "{1}{U}{U}", power: "3", toughness: "1", printed_name: italianOne[0]?.[0], printed_type_line: italianOne[0]?.[1] },
    { name: "Petty Theft", type_line: "Instant", oracle_text: "Return", mana_cost: "{1}{U}", printed_name: italianOne[1]?.[0], printed_type_line: italianOne[1]?.[1] },
  ],
});
const FIRST = {
  sets: [
    set("khm", { name: "Kaldheim", block: "Somewhere", card_count: 5, printed_size: 2 }), set("pkhm", { parent_set_code: "khm", set_type: "promo", card_count: 1 }),
    set("akhm", { digital: true }), set("pmic", { parent_set_code: "akhm", card_count: 1 }), set("bchr", { card_count: 1 }),
  ],
  rows: [
    row("khm", "1", "Axgard Braggart", { artist: "Somebody", rarity: "uncommon", cardmarket_id: 532042, tcgplayer_id: 230675, power: "3", toughness: "3" }),
    italian("khm", "1", "Axgard Braggart", "Fanfarone di Axgard", { image_status: "placeholder" }),
    row("khm", "12a", BORROWER, { ...faces(), image_uris: undefined, card_faces: faces().card_faces.map((face, i) => ({ ...face, image_uris: { grid: `https://example.com/grid/${i}.jpg` } })) }),
    row("khm", "13", "Only Japanese", { lang: "ja" }), row("khm", "14", "Only on a Screen", { games: ["arena"] }),
    row("khm", "15", "Etched", { finishes: ["etched", "glossy"], tcgplayer_id: 5, tcgplayer_etched_id: 6, cardmarket_id: 7, oversized: true, image_status: "missing", image_uris: { grid: "https://example.com/soon.webp" } }),
    row("pkhm", "1", "Axgard Braggart", { finishes: [], flavor_name: "Somebody Else" }),
    row("bchr", "1", "Only Japanese", { lang: "ja" }), row("akhm", "1", "Digital", { games: ["arena"] }), row("later", "1", "Too Early"),
  ],
};

test("every field goes in its place", async () => {
  const { sets, migrations, cards } = await importAnswers(FIRST);
  expect(sets).toMatchObject({ status: "ok", error: null, stats: { sets: 4, sets_added: 4, sets_not_listed: [] } });
  expect(migrations).toMatchObject({ status: "ok", stats: { listed: 0 } });
  expect(cards).toMatchObject({
    status: "ok", version: expect.stringMatching(/^1970-01-01T/),
    stats: { rows: 10, rows_en: 4, rows_it: 1, sets_unknown: ["later"], numbers_left_out: 3, cards: 3, cards_added: 3, printings_added: 4, versions_written: 6, finishes_unknown: ["glossy"], search: 4 },
  });

  const { rows: saved } = await sql`
    SELECT s.code, s.name, s.set_type AS type, s.series_name AS series, s.released_on AS day, s.card_count AS count, s.card_count_official AS official, s.is_digital AS digital, s.icon_url AS icon, p.code AS parent
      FROM catalog.card_set s LEFT JOIN catalog.card_set p ON p.set_id = s.parent_set_id ORDER BY s.code`.execute(db);
  const common = { series: null, day: "2021-02-05", official: null, digital: false, parent: null, type: "expansion" };
  expect(saved).toEqual([
    { ...common, code: "bchr", name: "Set bchr", count: 0, icon: "https://example.com/bchr.svg?1" },
    { ...common, code: "khm", name: "Kaldheim", series: "Somewhere", count: 3, official: 2, icon: "https://example.com/khm.svg?1" },
    { ...common, code: "pkhm", name: "Set pkhm", type: "promo", count: 1, icon: "https://example.com/pkhm.svg?1", parent: "khm" },
    { ...common, code: "pmic", name: "Set pmic", count: 1, icon: "https://example.com/pmic.svg?1" },
  ]);

  expect(await printings()).toMatchObject([
    { at: "khm 1", card: "Axgard Braggart", ids: ["khm-1-en", "khm-1-it"] }, { at: "khm 12a", card: BORROWER }, { at: "khm 15", card: "Etched" }, { at: "pkhm 1", card: "Axgard Braggart" },
  ]);
  const { rows: languages } = await sql`
    SELECT s.code || ' ' || i.printed_code AS at, i.lang_code AS lang, i.printed_name AS name, i.image_large_url AS picture, r.code AS rarity, p.artist
      FROM catalog.printing p JOIN catalog.printing_i18n i USING (printing_id) JOIN catalog.card_set s USING (set_id) JOIN catalog.rarity r USING (rarity_id) ORDER BY 1, 2`.execute(db);
  expect(languages).toEqual([
    { at: "khm 1", lang: "en", name: null, picture: "https://example.com/grid/khm-1-en.jpg?7", rarity: "uncommon", artist: "Somebody" },
    { at: "khm 1", lang: "it", name: "Fanfarone di Axgard", picture: null, rarity: "uncommon", artist: "Somebody" },
    { at: "khm 12a", lang: "en", name: null, picture: "https://example.com/grid/0.jpg", rarity: "common", artist: null },
    { at: "khm 15", lang: "en", name: null, picture: null, rarity: "common", artist: null },
    { at: "pkhm 1", lang: "en", name: "Somebody Else", picture: "https://example.com/grid/pkhm-1-en.jpg?7", rarity: "common", artist: null },
  ]);
  expect(await texts("Axgard Braggart")).toEqual([
    { lang: "en", name: "Axgard Braggart", type: "Creature", text: "Text of Axgard Braggart" }, { lang: "it", name: "Fanfarone di Axgard", type: "Creatura", text: "Testo di Fanfarone di Axgard" },
  ]);
  const { rows: [card] } = await sql<{ attributes: object }>`SELECT attributes FROM catalog.card WHERE name = ${BORROWER}`.execute(db);
  expect(card!.attributes).toEqual({
    oracle_id: `oracle of ${BORROWER}`, layout: "adventure", mana_value: 1, colors: [], color_identity: [], keywords: [], legalities: { legacy: "legal" },
    faces: [{ name: "Brazen Borrower", type_line: "Creature", mana_cost: "{1}{U}{U}", power: "3", toughness: "1" }, { name: "Petty Theft", type_line: "Instant", mana_cost: "{1}{U}" }],
  });

  const plain = { size: "standard", manual: false, price: null };
  expect(await versions("khm", "1")).toMatchObject([{ ...plain, finish: "normal", cardmarket: "532042", tcgplayer: "230675" }, { ...plain, finish: "foil", cardmarket: "532042", tcgplayer: "230675" }]);
  expect(await versions("khm", "15")).toMatchObject([{ ...plain, finish: "etched", size: "jumbo", cardmarket: null, tcgplayer: "6" }]);
  expect(await versions("pkhm", "1")).toMatchObject([{ ...plain, finish: "normal", cardmarket: null, tcgplayer: null }]); // no finishes in the source
  expect(await found("somebody else")).toEqual(["pkhm 1"]);
});

test("a second reading writes nothing, also with another number after the address of every symbol", async () => {
  await importAnswers(FIRST);
  const before = await everything();
  const { sets, cards } = await importAnswers({ ...FIRST, sets: FIRST.sets.map((one) => ({ ...one, icon_svg_uri: one.icon_svg_uri!.replace("?1", "?2") })) });
  expect(sets).toMatchObject({ status: "ok", stats: { sets_added: 0, sets_changed: 0, search: 0 } });
  expect(cards).toMatchObject({ status: "ok", stats: { cards_added: 0, cards_changed: 0, texts_written: 0, printings_added: 0, printings_changed: 0, versions_written: 0, links_changed: { cardmarket: 0, tcgplayer: 0 }, search: 0 } });
  expect(await everything()).toEqual(before);
});

test("a set with another code and a card with another set and number stay the same rows, with their copies", async () => {
  const rows = [row("khm", "276", "First"), row("khm", "277", "Second"), row("mb1", "5", "Third")];
  await importAnswers({ rows });
  const before = await printings();
  await own(mario, await versionId("khm", "276"));
  const holding = await own(mario, await versionId("mb1", "5"));
  const collection = await collectionOf("mb1", holding);

  // The numbers 276 and 277 are exchanged, khm is now kal, and the card of mb1 is in it.
  const at = (one: (typeof rows)[number], number: string) => ({ ...one, set: "kal", set_id: "set-khm", collector_number: number });
  const again = { sets: [set("kal", { id: "set-khm" })], rows: [at(rows[0]!, "277"), at(rows[1]!, "276"), at(rows[2]!, "300")] };
  const { sets, cards } = await importAnswers(again);
  expect(sets!.stats).toMatchObject({ sets_added: 0, sets_changed: 1, sets_not_listed: ["mb1"] });
  expect(cards!.stats).toMatchObject({ printings_added: 0, printings_changed: 3, copies_set_free: 1 });
  const idOf = Object.fromEntries(before.map(({ card, id }) => [card, id]));
  expect(await printings()).toMatchObject([{ at: "kal 276", card: "Second", id: idOf.Second }, { at: "kal 277", card: "First", id: idOf.First }, { at: "kal 300", card: "Third", id: idOf.Third }]);
  expect(await copies(mario.userId)).toEqual(["kal 277 normal it 1", "kal 300 normal it 1"]);
  expect(await itemsOf(collection)).toBe(0); // it completes the set where the card was

  // Its cards are all in another set, and a listed set without cards keeps its count.
  expect(await setCounts()).toEqual({ kal: 3, mb1: 3 });
  await importAnswers({ ...again, sets: [...again.sets, set("new")] });
  await importAnswers({ ...again, sets: [...again.sets, set("new")] });
  expect(await setCounts()).toEqual({ kal: 3, mb1: 0, new: 3 });
});

test("two sets that exchange their codes, and a code that goes to a new set", async () => {
  await importAnswers({ sets: [set("aaa", { name: "A" }), set("bbb", { name: "B" }), set("ccc", { name: "C" })] });
  const { sets } = await importAnswers({ sets: [set("bbb", { id: "set-aaa", name: "A" }), set("aaa", { id: "set-bbb", name: "B" }), set("ccc", { id: "set-new", name: "Another" })] });
  expect(sets!.status).toBe("ok");
  const { rows } = await sql`SELECT code, name FROM catalog.card_set ORDER BY code`.execute(db);
  expect(rows).toEqual([{ code: "aaa", name: "B" }, { code: "bbb", name: "A" }, { code: "ccc", name: "Another" }]);
});

test("the number of a withdrawn card goes to another one, and the copies stay on the first", async () => {
  await importAnswers({ rows: [row("khm", "276", "Stays"), row("khm", "277", "Goes"), row("sld", "7013", "Command Tower")] });
  await own(mario, await versionId("khm", "277"));
  await own(mario, await versionId("sld", "7013"));
  const [stays, goes, tower] = await printings();
  await importAnswers({
    rows: [{ ...row("khm", "276", "Stays"), collector_number: "277" }, row("sld", "7013", "Brainstorm", { id: "another" })], migrations: [deleted("khm-277-en"), deleted("sld-7013-en")],
  });
  expect(await printings()).toMatchObject([
    { at: "khm 277", id: stays!.id, retired: false }, { at: `khm 277-old${goes!.id}`, id: goes!.id, retired: true },
    { at: "sld 7013", card: "Brainstorm", retired: false }, { at: `sld 7013-old${tower!.id}`, card: "Command Tower", id: tower!.id, retired: true },
  ]);
  expect(await copies(mario.userId)).toEqual([`khm 277-old${goes!.id} normal it 1`, `sld 7013-old${tower!.id} normal it 1`]);
});

test("a withdrawn number that comes back with a new id is the same printing", async () => {
  await importAnswers({ rows: [row("khm", "1", "Back")] });
  const [before] = await printings();
  await importAnswers({ rows: [row("khm", "2", "Another")], migrations: [deleted("khm-1-en")] });
  expect(await printings()).toMatchObject([{ at: "khm 1", retired: true }, { at: "khm 2" }]);
  // The old id is still in a file that is older than the list of the migrations.
  const { cards } = await importAnswers({ rows: [row("khm", "2", "Another"), row("khm", "1", "Back"), row("khm", "1", "Back", { id: "new" })], migrations: [deleted("khm-1-en")] });
  expect(cards!.stats.rows_merged_or_deleted).toBe(1);
  expect(await printings()).toMatchObject([{ at: "khm 1", id: before!.id, retired: false, ids: ["khm-1-en", "new"] }, { at: "khm 2" }]);
});

test("an old id in the file does not bring a printing back, and its number does not count as left out", async () => {
  const rows = [row("khm", "1", "Goes"), row("khm", "2", "Stays")];
  await importAnswers({ rows });
  await importAnswers({ rows, migrations: [deleted("khm-1-en")] });
  expect(await printings()).toMatchObject([{ at: "khm 1", retired: true }, { at: "khm 2", retired: false }]);
  expect(await setCounts()).toEqual({ khm: 3 });
});

test("the Italian text is the most complete one, in any order of the file", async () => {
  const rows = [
    row("aaa", "1", BORROWER, faces()),
    row("aaa", "1", BORROWER, { ...faces([["Furfante Sfrontato"]]), lang: "it", released_at: "2026-01-01" }),
    row("bbb", "1", BORROWER, { ...faces([["Furfante Sfrontato", "Creatura"], ["Piccolo Furto", "Istantaneo"]]), lang: "it" }),
    row("ccc", "1", BORROWER, { ...faces([["Furfante Sfrontato"], ["Piccolo Furto"]]), lang: "it", released_at: "2026-01-01" }),
    row("7ed", "115", "No Name", { lang: "it" }), row("sos", "12", "Elite Interceptor // Rejoinder", { ...faces(), lang: "it", card_faces: [{ name: "Elite Interceptor", printed_name: "Intercettatrice d'Élite" }, { name: "Rejoinder" }] }),
  ];
  for (const order of [rows, rows.toReversed()]) {
    await withoutCards();
    const { cards } = await importAnswers({ rows: order });
    expect(cards).toMatchObject({ status: "ok", stats: { italian_rows_without_name: 1, italian_rows_with_some_names: 2, cards_with_italian_name: 2 } });
    expect((await texts(BORROWER))[1]).toEqual({ lang: "it", name: "Furfante Sfrontato // Piccolo Furto", type: "Creatura // Istantaneo", text: null });
    expect(await texts("No Name")).toEqual([{ lang: "en", name: "No Name", type: "Creature", text: "Text of No Name" }]);
    expect(await found("intercettatrice")).toEqual(["sos 12"]);
  }
  // A name that is not in the source any more stays, and a new one is found.
  await importAnswers({ rows: [row("aaa", "1", BORROWER, faces()), italian("7ed", "115", "No Name", "Nome Nuovo")] });
  expect((await texts(BORROWER))[1]).toMatchObject({ name: "Furfante Sfrontato // Piccolo Furto" });
  expect(await found("nome nuovo")).toEqual(["7ed 115"]);
});

test("a card that can be turned has its name once", async () => {
  const twice = (more = {}) => row("sld", "1", "Terror // Terror", {
    layout: "reversible_card", oracle_id: undefined, type_line: undefined, oracle_text: undefined, card_faces: [1, 2].map(() => ({ name: "Terror", oracle_id: "oracle of Terror", type_line: "Instant", oracle_text: "Destroy", ...more })), ...more,
  });
  await importAnswers({ rows: [twice({ flavor_name: "Optimus Prime" })] });
  expect(await texts("Terror")).toEqual([{ lang: "en", name: "Terror", type: "Instant", text: "Destroy" }]);
  await importAnswers({ rows: [twice(), row("aaa", "9", "Terror", { type_line: "Sorcery" })] });
  expect(await texts("Terror")).toMatchObject([{ type: "Sorcery" }]); // the row that is not of both sides
  expect((await printings()).map(({ card }) => card)).toEqual(["Terror", "Terror"]);
});

test("without an English row the products come from the Italian one, then from the first other language", async () => {
  const { cards } = await importAnswers({
    rows: [
      italian("rin", "1", "Abu Ja'far", "Abu Ja'far", { cardmarket_id: 19346 }), row("rin", "1", "Abu Ja'far", { lang: "de", cardmarket_id: 1 }),
      italian("fbb", "290", "Underground Sea", "Mare Sotterraneo"), row("fbb", "290", "Underground Sea", { lang: "fr", cardmarket_id: 15482 }), row("fbb", "290", "Underground Sea", { lang: "de", tcgplayer_id: 8 }),
      italian("psal", "1", "Nobody", "Nessuno"),
    ],
  });
  expect(cards!.stats).toMatchObject({ printings_without_english: 3, printings_without_english_nor_product: 1 });
  expect(await versions("rin", "1")).toMatchObject([{ cardmarket: "19346" }, { cardmarket: "19346" }]);
  expect(await versions("fbb", "290")).toMatchObject([{ cardmarket: "15482", tcgplayer: "8" }, { cardmarket: "15482", tcgplayer: "8" }]);
});

test("a foil that only the Italian row has is a version too", async () => {
  await importAnswers({ rows: [row("7ed", "1", "Angel", { finishes: ["nonfoil"] }), italian("7ed", "1", "Angel", "Angelo", { finishes: ["foil"] })] });
  expect((await versions("7ed", "1")).map(({ finish }) => finish)).toEqual(["normal", "foil"]);
});

test("a version added by a merge takes the link and the price when the source lists it", async () => {
  await saveDay("magic", 0, { 7: [1, 3] });
  await saveSingles("magic", [7]);
  await importAnswers({ rows: [row("khm", "1", "Card", { finishes: ["nonfoil"], cardmarket_id: 7 })] });
  expect(await versions("khm", "1")).toMatchObject([{ finish: "normal", price: "1.00" }]);
  await sql`INSERT INTO catalog.printing_variant (printing_id, finish, is_manual) SELECT printing_id, 'foil', true FROM catalog.printing`.execute(db);
  await own(mario, await versionId("khm", "1", "foil"), 1, { daysAgo: 3 });
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);

  await importAnswers({ rows: [row("khm", "1", "Card", { finishes: ["nonfoil"], cardmarket_id: 7 })] });
  expect((await versions("khm", "1"))[1]).toMatchObject({ manual: true, cardmarket: null, price: null });
  await importAnswers({ rows: [row("khm", "1", "Card", { cardmarket_id: 7 })] });
  expect((await versions("khm", "1"))[1]).toMatchObject({ manual: false, cardmarket: "7", price: "3.00" });
  const { rows: due } = await sql`SELECT user_id::text AS id, current_date - value_due_from AS days FROM portfolio.app_user WHERE value_due_from <= current_date`.execute(db);
  expect(due).toEqual([{ id: mario.userId, days: 3 }]);
  await forgetDays();
});

test("a stop between the cards and the people is made good by the next run", async () => {
  const rows = [row("aaa", "1", "Card"), row("bbb", "1", "Another")];
  await importAnswers({ rows });
  const collection = await collectionOf("aaa", await own(mario, await versionId("aaa", "1")));
  const moved = [{ ...rows[0]!, set: "bbb", set_id: "set-bbb", collector_number: "2" }, rows[1]!];
  await asOwner((owner) => owner.query("UPDATE catalog.printing SET set_id = (SELECT set_id FROM catalog.card_set WHERE code = 'bbb'), collector_number = '2' WHERE collector_number = '1' AND set_id = (SELECT set_id FROM catalog.card_set WHERE code = 'aaa')"));
  expect(await itemsOf(collection)).toBe(1);
  const { cards } = await importAnswers({ rows: moved });
  expect(cards!.stats).toMatchObject({ printings_changed: 0, copies_set_free: 1 });
  expect(await itemsOf(collection)).toBe(0);
});

test("two saved printings that are one number in the source are joined, and one in two is counted", async () => {
  await importAnswers({ rows: [row("khm", "1", "Card"), italian("khm", "1s", "Card", "Carta")] });
  await own(mario, await versionId("khm", "1s"), 2);
  const { cards } = await importAnswers({ rows: [row("khm", "1", "Card"), italian("khm", "1s", "Card", "Carta", { collector_number: "1" })] });
  expect(cards!.stats).toMatchObject({ people_moved: 1, copies_moved: 2, printings_retired: 1, languages_split: 0 });
  expect(await copies(mario.userId)).toEqual(["khm 1 normal it 2"]);
  expect(await printings()).toMatchObject([{ at: "khm 1", ids: ["khm-1-en", "khm-1s-it"], retired: false }, { at: "khm 1s", ids: [], retired: true }]);
  const { cards: split } = await importAnswers({ rows: [row("khm", "1", "Card"), italian("khm", "1s", "Card", "Carta")] });
  expect(split!.stats).toMatchObject({ languages_split: 1, printings_added: 1 });
});

test("a failure is in the log, and only the sets stop the rest", async () => {
  expect(await importAnswers({ sets: null })).toMatchObject({ sets: { status: "failed", error: expect.stringContaining("404") } });
  expect(await importAnswers({ sets: null })).not.toHaveProperty("cards");
  const { migrations, cards } = await importAnswers({ rows: [row("khm", "1", "Card")], migrations: null });
  expect([migrations!.status, cards!.status]).toEqual(["failed", "failed"]); // without the old ids the cards could bring a merged one back
  expect((await importAnswers({ rows: [] , sets: [set("khm")] })).cards).toMatchObject({ status: "failed", error: "the file has no card in English or in Italian" });
  expect(await printings()).toEqual([]);
  expect(await importAnswers({ rows: [row("khm", "1", "Card")], migrations: [merged("a", "b")] })).toMatchObject({ cards: { status: "ok" } });
});
