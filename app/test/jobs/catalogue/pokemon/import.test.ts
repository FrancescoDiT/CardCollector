// The catalogue of TCGdex, from its answers to the database (WU-07).
import { beforeEach, expect, test, vi } from "vitest";
import { db, sql } from "@/server/db.ts";
import { withoutCards } from "../../../server/cards.ts";
import { own } from "../../../server/help.ts";
import { newPerson } from "../../prices/people.ts";
import { day, saveDay, saveSingles } from "../../prices/saved.ts";
import { everything } from "../everything.ts";
import { importAgain, importSets, source, versionsOf, wordsOf, type Card, type Set } from "./answers.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
beforeEach(async () => {
  await withoutCards();
  source.onAsk = () => {};
});

const card = (id: string, list: object[] = [{}], rest: object = {}): Card =>
  ({ id, name: `Card ${id}`, variants_detailed: list.map((one, at) => ({ type: "normal", size: "standard", variantId: `v${at}`, ...one })), ...rest });
const GENERATED = [{ variantId: "generated" }];
const priced = (...names: string[]) => ({ pricing: { tcgplayer: { unit: "USD", ...Object.fromEntries(names.map((name) => [name, {}])) } } });
const withMarket = (id: number) => ({ thirdParty: { cardmarket: id } });

const CARDS: Card[] = [
  card("exu-%3F", [{ type: "holo", thirdParty: { cardmarket: 276646, tcgplayer: 90167 } }], {
    name: "Unown", rarity: "Uncommon", illustrator: "Somebody", image: "https://example.com/en/1", hp: 60, types: ["Psychic"], stage: "Basic", attacks: [{ name: "Hidden Power" }],
    it: { name: "Unown ", rarity: "Non comune", image: "https://example.com/it/1", attacks: [{ name: "Introforza" }], variants_detailed: [{ type: "Olografica", variantId: "x" }] },
  }),
  card("exu-2", GENERATED, { category: "Trainer", rarity: null, effect: "Draw a card.", trainerType: "Item", it: { name: "Pozione", effect: "Pesca una carta." } }),
];
const FIRST: Set[] = [
  { id: "exu", name: "Unseen Forces", it: "Forze Segrete ", serie: { id: "ex", name: "EX" }, releaseDate: "2005-08-22", abbreviation: { official: "UF" }, symbol: "https://example.com/s", logo: "https://example.com/l", cards: CARDS },
  { id: "SV10", name: "Capital Letters", releaseDate: "2025", cards: [card("SV10-001")] },
  { id: "sv10", name: "Small Letters", cards: [card("sv10-001")] },
  { id: "A3a", name: "Digital", serie: { id: "tcgp", name: "Pocket" }, cards: [card("A3a-001")] },
];

test("every field goes in its place", async () => {
  const { sets, cards } = await importSets(FIRST);
  expect(sets).toMatchObject({ status: "ok", stats: { sets: 3, digital: 1 } });
  expect(cards).toMatchObject({ status: "ok", stats: { sets_read: ["exu", "SV10", "sv10"], sets: 3, digital: 1, cards: 4, cards_added: 4, italian_names: 2, italian_images: 1, cards_linked: 1, versions: 4, lists_made_up: 1, cards_without_finishes: 1, search: 4 } });
  const { rows: saved } = await sql`
    SELECT r.external_id AS ref, slug, code, name, region, series_name AS series, released_on AS day, card_count AS count, card_count_official AS official, icon_url AS icon, logo_url AS logo,
           (SELECT name FROM catalog.card_set_i18n i WHERE i.set_id = s.set_id AND lang_code = 'it') AS it FROM catalog.card_set s JOIN catalog.set_ref r USING (set_id) ORDER BY s.set_id`.execute(db);
  const other = { region: "intl", code: null, series: "Invented", day: null, count: 1, official: 1, icon: null, logo: null, it: null };
  expect(saved).toEqual([
    { ref: "exu", slug: "exu", code: "UF", name: "Unseen Forces", region: "intl", series: "EX", day: "2005-08-22", count: 2, official: 2, icon: "https://example.com/s", logo: "https://example.com/l", it: "Forze Segrete" },
    { ...other, ref: "SV10", slug: "SV10", name: "Capital Letters" },
    { ...other, ref: "sv10", slug: "sv10", name: "Small Letters" },
  ]);
  const { rows } = await sql`
    SELECT p.collector_number AS number, y.name AS rarity, y.code, p.artist, c.name, c.type_line AS type, c.attributes, t.lang_code AS lang, t.name AS text, t.rules_text AS rules, t.attributes AS words,
           i.printed_code AS printed, i.printed_name AS "printedName", i.image_large_url AS image
      FROM catalog.printing p JOIN catalog.printing_ref r USING (printing_id) JOIN catalog.card c USING (card_id) JOIN catalog.card_i18n t USING (card_id)
      JOIN catalog.printing_i18n i ON i.printing_id = p.printing_id AND i.lang_code = t.lang_code LEFT JOIN catalog.rarity y USING (rarity_id)
     WHERE r.external_id LIKE 'exu-%' ORDER BY p.collector_number = '2', t.lang_code`.execute(db);
  const unown = {
    number: "?", printed: "?", rarity: "Uncommon", code: "Uncommon", artist: "Somebody", name: "Unown", type: "Pokemon", text: "Unown", printedName: "Unown", rules: null,
    attributes: { tcgdex_id: "exu-%3F", hp: 60, types: ["Psychic"], stage: "Basic", attacks: [{ name: "Hidden Power" }] },
  };
  const potion = { number: "2", printed: "2", rarity: null, code: null, artist: null, name: "Card exu-2", type: "Trainer", attributes: { tcgdex_id: "exu-2", trainer_type: "Item" }, words: {}, image: null };
  expect(rows).toEqual([
    { ...unown, lang: "en", words: { attacks: [{ name: "Hidden Power" }] }, image: "https://example.com/en/1" },
    { ...unown, lang: "it", words: { attacks: [{ name: "Introforza" }] }, image: "https://example.com/it/1" },
    { ...potion, lang: "en", text: "Card exu-2", printedName: "Card exu-2", rules: "Draw a card." },
    { ...potion, lang: "it", text: "Pozione", printedName: "Pozione", rules: "Pesca una carta." },
  ]);
  expect((await sql`SELECT 1 FROM catalog.rarity WHERE name = 'Non comune'`.execute(db)).rows).toEqual([]);
  expect(await versionsOf("exu-%3F")).toMatchObject([{ words: "holo", mark: "v0", cardmarket: "276646", tcgplayer: "90167" }]);
  expect(await versionsOf("exu-2")).toMatchObject([{ words: "normal", mark: "generated", unconfirmed: true }]);
});

test("only the cards that exist in Italian are asked in Italian, and nothing of a digital set", async () => {
  const { asked } = await importSets(FIRST);
  expect(asked.filter((path) => path.startsWith("/it/"))).toEqual(["/it/sets", "/it/sets/exu", "/it/sets/SV10", "/it/sets/sv10", "/it/cards/exu-%253F", "/it/cards/exu-2"]);
  expect(asked.filter((path) => path.includes("A3a"))).toEqual(["/en/sets/A3a"]);
  expect(new globalThis.Set(asked).size).toBe(asked.length); // and nothing twice
});

test("a second import of the same answers writes nothing", async () => {
  await importSets(FIRST);
  const before = await everything();
  const { cards } = await importAgain();
  expect(cards).toMatchObject({ status: "ok", stats: { cards: 4, cards_added: 0, search: 0 } });
  expect(await everything()).toEqual(before);
});

test("what the source loses in Italian stays, and what it corrects changes", async () => {
  await importSets(FIRST);
  const times = async () => new Map((await sql<{ slug: string; at: string }>`SELECT slug, updated_at::text AS at FROM catalog.card_set`.execute(db)).rows.map(({ slug, at }) => [slug, at]));
  const before = await times();
  const { it: _, ...lost } = CARDS[1]!;
  await importAgain([{ ...FIRST[0]!, it: undefined, releaseDate: "2005-08-23", cards: [{ ...CARDS[0]!, rarity: "Rare", it: { name: "Unown?", image: null } }, lost as Card] }, ...FIRST.slice(1)]);
  const after = await times();
  expect([...after].filter(([slug, at]) => at !== before.get(slug)).map(([slug]) => slug)).toEqual(["exu"]);
  // The Italian set has gone, so its cards are not asked and keep everything.
  const texts = async () => (await sql<{ name: string; image: string | null }>`SELECT printed_name AS name, image_large_url AS image FROM catalog.printing_i18n WHERE lang_code = 'it' ORDER BY printed_code = '2'`.execute(db)).rows;
  expect(await texts()).toEqual([{ name: "Unown", image: "https://example.com/it/1" }, { name: "Pozione", image: null }]);
  expect((await sql`SELECT released_on AS day, (SELECT name FROM catalog.card_set_i18n) AS it FROM catalog.card_set WHERE slug = 'exu'`.execute(db)).rows).toEqual([{ day: "2005-08-23", it: "Forze Segrete" }]);
  expect((await sql`SELECT r.name FROM catalog.printing p JOIN catalog.rarity r USING (rarity_id) WHERE collector_number = '?'`.execute(db)).rows).toEqual([{ name: "Rare" }]);

  await importAgain([{ ...FIRST[0]!, cards: [{ ...CARDS[0]!, it: { name: "Unown!", image: null, attacks: null, abilities: [{ name: "Nuova" }] } }, lost as Card] }]);
  expect(await texts()).toEqual([{ name: "Unown!", image: "https://example.com/it/1" }, { name: "Pozione", image: null }]);
  expect((await sql<{ attributes: object }>`SELECT attributes FROM catalog.card_i18n WHERE lang_code = 'it' AND name LIKE 'Unown%'`.execute(db)).rows).toEqual([{ attributes: { attacks: [{ name: "Introforza" }], abilities: [{ name: "Nuova" }] } }]);
});

const small = (id: string, ...cards: Card[]): Set => ({ id, name: `Set ${id}`, cards: cards.length > 0 ? cards : [card(`${id}-1`)] });
const cardsAsked = (asked: string[]) => asked.filter((path) => path.includes("/cards/")).map((path) => path.split("/").at(-1));

test("a set that cannot be read does not stop the others nor the end of the first import, and the next one asks only for it", async () => {
  const broken = small("b", card("b-1"), { ...card("b-2"), name: null as unknown as string });
  const first = await importSets([small("a"), broken, small("c")]);
  expect(first.sets.status).toBe("ok");
  expect(first.cards).toMatchObject({ status: "partial", error: expect.stringMatching(/^sets not read: b \(.*\/en\/cards\/b-2: .*name\)$/), stats: { sets_read: ["a", "c"], sets: 2, cards: 2, search: 2 } });
  expect((await sql`SELECT collector_number FROM catalog.printing`.execute(db)).rows).toHaveLength(2);

  const second = await importSets([small("a"), small("b"), small("c")]);
  expect(second.cards).toMatchObject({ status: "ok", stats: { sets_read: ["b"], cards: 1 } });
  expect(second.asked).toEqual(["/en/sets", "/it/sets", "/en/sets/b", "/it/sets/b", "/en/cards/b-1"]);
});

test("with many sets that cannot be read the first import is not over", async () => {
  const ids = Array.from({ length: 11 }, (_, i) => `b${i}`);
  const broken = ids.map((id) => small(id, { ...card(`${id}-1`), name: null as unknown as string }));
  const first = await importSets([small("a"), ...broken]);
  expect(first.cards).toMatchObject({ status: "failed", stats: { sets_read: ["a"] } });
  const second = await importSets([small("a"), small("b0"), ...broken.slice(1)]);
  expect(second.cards).toMatchObject({ status: "partial", stats: { sets_read: ["b0"] } });
  const third = await importSets([small("a"), ...ids.map((id) => small(id))]);
  expect([third.cards.status, cardsAsked(third.asked)]).toEqual(["ok", ids.slice(1).map((id) => `${id}-1`)]);
});

test("a set that the source does not have at the first reading is asked again with its cards", async () => {
  const { sets, cards } = await importSets([small("a")], ["a", "nowhere"]);
  expect(sets).toMatchObject({ status: "partial", error: "sets not read: nowhere (TCGdex does not have it)", stats: { sets: 1 } });
  expect(cards).toMatchObject({ status: "failed", error: "sets not read: nowhere (TCGdex does not have it)" });
});

test("an import that is stopped goes on from there", async () => {
  const stop = new AbortController();
  source.onAsk = (path) => void (path === "/en/cards/b-1" && stop.abort(new Error("stopped before the end")));
  const { cards } = await importSets([small("a"), small("b"), small("c")], [], stop);
  expect(cards).toMatchObject({ status: "failed", error: "stopped before the end", stats: { sets_read: ["a"] } });
  source.onAsk = () => {};
  const next = await importSets();
  expect([next.cards.status, cardsAsked(next.asked)]).toEqual(["ok", ["b-1", "c-1"]]);
});

test("the sets that are asked for are read, and the row says that the others are missing", async () => {
  const all = [small("a"), small("b"), small("c")];
  const trial = await importSets(all, ["b", "a"]);
  expect(trial.cards).toMatchObject({ status: "failed", error: "only these sets were asked for: b, a", stats: { sets_read: ["b", "a"] } });
  expect(cardsAsked((await importSets(all, ["b"])).asked)).toEqual(["b-1"]); // also when it was read already
  const rest = await importSets(all);
  expect([rest.cards.status, cardsAsked(rest.asked)]).toEqual(["ok", ["c-1"]]);
});

test("a card that is not listed any more is withdrawn until it comes back, and an answer with a few of the cards is refused", async () => {
  const cards = [1, 2, 3, 4].map((n) => card(`a-${n}`));
  const withdrawn = async () => (await sql<{ n: string }>`SELECT collector_number AS n FROM catalog.printing WHERE retired_on = current_date ORDER BY 1`.execute(db)).rows.map(({ n }) => n);
  await importSets([small("a", ...cards)]);
  const less = await importAgain([{ ...small("a", ...cards.slice(0, 3)), cardCount: { total: 5, official: 4 } }]);
  expect(less.cards).toMatchObject({ status: "ok", stats: { cards_withdrawn: ["a-4"], different_counts: { a: { said: 5, listed: 3 } } } });
  expect(await withdrawn()).toEqual(["4"]);
  const few = await importAgain([small("a", cards[0]!)]);
  expect(few.cards).toMatchObject({ status: "failed", error: "sets not read: a (it lists 1 cards, and 3 are saved)" });
  expect(await withdrawn()).toEqual(["4"]);
  const back = await importAgain([small("a", ...cards.slice(1), { ...cards[0]!, isMissing: true })]);
  expect(back.cards).toMatchObject({ status: "ok", stats: { cards_without_answer: ["a-1"] } });
  expect(await withdrawn()).toEqual([]);
});

test("the elements that are one version have one link, which does not move when the source changes their order", async () => {
  const same = [31, 12, 20].map((id) => ({ stamp: ["player-rewards"], ...withMarket(id) }));
  const { cards } = await importSets([small("a", card("a-1", [{ ...withMarket(5) }, ...same]))]);
  expect(cards.stats).toMatchObject({ versions: 2, repeated_versions: { "a-1": { cardmarket: ["20", "31"], tcgplayer: [] } } });
  const links = async () => (await versionsOf("a-1")).map(({ words, cardmarket }) => [words, cardmarket]);
  expect(await links()).toEqual([["normal", "5"], ["normal player-rewards", "12"]]);
  const before = await everything();
  await importAgain([small("a", card("a-1", [same[2]!, { variantId: "v0", ...withMarket(5) }, same[0]!, same[1]!].map((one) => ({ variantId: "v1", ...one }))))]);
  expect((await everything())["market.product_ref"]).toEqual(before["market.product_ref"]);
  await importAgain([small("a", card("a-1", [{ ...withMarket(5) }, { ...same[0]! }, { stamp: ["player-rewards"], ...withMarket(3) }]))]);
  expect(await links()).toEqual([["normal", "5"], ["normal player-rewards", "3"]]); // the saved one is not among them any more
  await importAgain([small("a", card("a-1", [{}, { stamp: ["player-rewards"] }]))]);
  expect(await links()).toEqual([["normal", "5"], ["normal player-rewards", "3"]]); // an id that goes away changes nothing
});

test("cards that share a product are in the log", async () => {
  const { cards } = await importSets([small("a", card("a-1", [withMarket(5), { type: "holo", ...withMarket(5) }]), card("a-2", [withMarket(6)])), small("b", card("b-1", [withMarket(6)]))]);
  expect(cards.stats.shared_products).toEqual({ 6: ["a-2", "b-1"] });
  expect((await importSets(source.sets, ["b"])).cards.stats.shared_products).toEqual({ 6: ["a-2", "b-1"] });
});

test("when the real list arrives the made up versions go away, except the ones that somebody uses", async () => {
  const id = (list: object[], rest: object = {}) => [small("a", ...["a-1", "a-2", "a-3"].map((one) => card(one, list, rest)))];
  await importSets(id(GENERATED));
  expect(await versionsOf("a-1")).toMatchObject([{ words: "normal", unconfirmed: true }]);
  const mario = await newPerson();
  await own(mario, (await versionsOf("a-2"))[0]!.id);

  const { cards } = await importAgain(id(GENERATED, { ...priced("holofoil", "reverse-holofoil"), ...withMarket(9) }));
  expect(cards.stats).toMatchObject({ made_up_but_used: { "a-2": ["normal"] }, lists_made_up: 3 });
  expect([await wordsOf("a-1"), await wordsOf("a-2")]).toEqual([["holo", "reverse"], ["normal", "holo", "reverse"]]);
  await importAgain(id(GENERATED)); // a bad answer adds nothing
  expect(await wordsOf("a-1")).toEqual(["holo", "reverse"]);

  const [holo, reverse] = await versionsOf("a-3");
  await sql`INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id) SELECT ${mario.userId}, printing_id, variant_id FROM catalog.printing_variant WHERE variant_id = ${reverse!.id}`.execute(db);
  await importAgain(id([{ type: "holo" }]));
  expect(await versionsOf("a-1")).toMatchObject([{ words: "holo", mark: "v0", cardmarket: "9" }]);
  expect(await versionsOf("a-3")).toMatchObject([{ id: holo!.id, words: "holo", mark: "v0" }, { words: "reverse", mark: "generated" }]);
  expect((await sql`SELECT 1 FROM catalog.printing p WHERE NOT EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id)`.execute(db)).rows).toEqual([]);
});

test("a version entered by hand is not touched", async () => {
  await importSets([small("a", card("a-1", [withMarket(1)]))]);
  await sql`INSERT INTO catalog.printing_variant (printing_id, finish, detail, attributes, is_manual) SELECT printing_id, 'normal', 'error', '{"by": "hand"}', true FROM catalog.printing`.execute(db);
  await importAgain([small("a", card("a-1", [withMarket(1), { stamp: ["error"] }]))]);
  expect((await sql`SELECT attributes, is_manual AS "isManual" FROM catalog.printing_variant WHERE detail = 'error'`.execute(db)).rows).toEqual([{ attributes: { by: "hand" }, isManual: true }]);
});

test("the first link of a card that somebody has marks its days, and its price is there at once", async () => {
  await importSets([small("a", card("a-1", [{ type: "reverse" }]))]);
  const [version] = await versionsOf("a-1");
  const mario = await newPerson();
  await own(mario, version!.id, 1, { daysAgo: 20 });
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
  await saveSingles("pokemon", [7]);
  await saveDay("pokemon", 1, { 7: [1, 4] });
  const due = async () => (await sql<{ day: string }>`SELECT value_due_from::text AS day FROM portfolio.app_user WHERE user_id = ${mario.userId}`.execute(db)).rows[0]!.day;

  const linked = [small("a", card("a-1", [{ type: "reverse", ...withMarket(7) }]))];
  await importAgain(linked);
  expect(await due()).toBe(day(20));
  expect((await sql`SELECT reference_price AS price, captured_on::text AS on FROM market.price_current WHERE variant_id = ${version!.id}`.execute(db)).rows).toEqual([{ price: "4.00", on: day(1) }]);
  await sql`UPDATE portfolio.app_user SET value_due_from = current_date + 1`.execute(db);
  await importAgain(linked);
  expect(await due()).toBe(day(-1)); // a link that is right marks nothing
});
