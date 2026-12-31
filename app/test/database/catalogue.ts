// Writes cards in a database of the tests, from a short list. The small catalogue is made with it (small.ts), and a test that needs one more card adds it
// to its own copy: `addCards` of test/server/cards.ts.
import type pg from "pg";

export type Game = "yugioh" | "pokemon" | "magic";

/**
 * The versions of a card with their price of today in euro, null for none. The words are finish, edition, detail and size, and what is as usual is left
 * out: "normal", "first", "foil", "holo set-logo|cosmos", "holo jumbo".
 */
export type Versions = Record<string, number | null>;

export type Card = {
  /** As the source writes it: "LOB-EN005", "006", "115". */
  number: string;
  /** Cards of Yu-Gi-Oh! and Magic with the same name are one card. In Pokémon each printing is a card of its own, as in the source. */
  name: string;
  it?: string;
  rarity?: string;
  versions: Versions;
  /** Printed on the Italian card. Without it nobody has read the code yet. */
  itCode?: string;
  /** Printed on the card in place of its name. */
  printedName?: string;
  /** The source does not list it any more. */
  retired?: true;
  /** Tells apart two pictures with the same code and rarity. */
  art?: string;
  type?: string;
  attributes?: object;
};

export type Set = {
  game: Game;
  code: string | null;
  name: string;
  /** Its key in the source. */
  slug: string;
  it?: string;
  itCode?: string;
  /** A date, or the days from today. */
  released: string | number | null;
  itReleased?: string;
  /** What the source counts. Without it the set is complete. */
  count?: number;
  /** The total printed on the cards of Pokémon. */
  official?: number;
  type?: string;
  series?: string;
  /** The slug of the set that it belongs to. */
  parent?: string;
  cards: Card[];
};

const EDITIONS = ["unlimited", "first", "limited"];
const FINISHES = ["normal", "foil", "etched", "holo", "reverse", "lenticular", "metal"];
export function versionOf(words: string) {
  const all = words.split(" ");
  const take = (known: string[], usual: string) => {
    const at = all.findIndex((word) => known.includes(word));
    return at < 0 ? usual : all.splice(at, 1)[0]!;
  };
  const version = { finish: take(FINISHES, "normal"), edition: take(EDITIONS, "none"), size: take(["jumbo"], "standard"), detail: "" };
  return { ...version, detail: all.join(" ") };
}

/** A set that is already there stays as it is, and gets the new cards. */
export async function writeSets(client: pg.Client, sets: readonly Set[]) {
  const one = async (text: string, values: unknown[]) => (await client.query<{ id: string }>(text, values)).rows[0]?.id ?? null;
  for (const set of sets) {
    const game = await one("SELECT game_id AS id FROM catalog.game WHERE code = $1", [set.game]);
    const known = await one("SELECT set_id AS id FROM catalog.card_set WHERE game_id = $1 AND slug = $2", [game, set.slug]);
    const setId = known ?? (await one(
      `INSERT INTO catalog.card_set (game_id, slug, code, name, set_type, series_name, card_count_official, attributes, released_on, parent_set_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, '{}', CASE WHEN $8 ~ '^-?\\d+$' THEN current_date + $8::int ELSE $8::date END,
               (SELECT set_id FROM catalog.card_set WHERE game_id = $1 AND slug = $9)) RETURNING set_id AS id`,
      [game, set.slug, set.code, set.name, set.type ?? null, set.series ?? null, set.official ?? null, set.released?.toString() ?? null, set.parent ?? null],
    ));
    if (!known && (set.it || set.itCode || set.itReleased)) {
      await one("INSERT INTO catalog.card_set_i18n (set_id, lang_code, name, local_code, released_on) VALUES ($1, 'it', $2, $3, $4)", [setId, set.it ?? set.name, set.itCode ?? null, set.itReleased ?? null]);
    }
    for (const card of set.cards) await writeCard(one, set.game, game!, setId!, card);
    await one(
      `UPDATE catalog.card_set SET card_count = coalesce($2, greatest(card_count, (SELECT count(DISTINCT collector_number) FROM catalog.printing WHERE set_id = $1 AND retired_on IS NULL)))
        WHERE set_id = $1`, [setId, set.count ?? null]);
  }
  await client.query("SELECT catalog.refresh_search()");
}

async function writeCard(one: (text: string, values: unknown[]) => Promise<string | null>, code: Game, game: string, setId: string, card: Card) {
  const known = code === "pokemon" ? null : await one("SELECT card_id AS id FROM catalog.card WHERE game_id = $1 AND name = $2", [game, card.name]);
  const cardId = known ?? (await one("INSERT INTO catalog.card (game_id, name, type_line, attributes) VALUES ($1, $2, $3, $4) RETURNING card_id AS id",
    [game, card.name, card.type ?? null, card.attributes ?? {}]));
  for (const [lang, name] of [["en", card.name], ["it", card.it]]) {
    if (name) await one("INSERT INTO catalog.card_i18n (card_id, lang_code, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [cardId, lang, name]);
  }
  const rarityId = card.rarity
    ? await one(
        `WITH new AS (INSERT INTO catalog.rarity (game_id, code, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING rarity_id)
         SELECT rarity_id AS id FROM new UNION ALL SELECT rarity_id FROM catalog.rarity WHERE game_id = $1 AND code = $2`,
        [game, card.rarity.toLowerCase(), card.rarity])
    : null;
  const printingId = await one(
    `INSERT INTO catalog.printing (game_id, card_id, set_id, rarity_id, collector_number, art_key, released_on, retired_on)
     SELECT $1, $2, $3, $4, $5, $6, released_on, CASE WHEN $7 THEN current_date - 30 END FROM catalog.card_set WHERE set_id = $3 RETURNING printing_id AS id`,
    [game, cardId, setId, rarityId, card.number, card.art ?? "", card.retired ?? false]);
  await one("INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code, printed_name) VALUES ($1, 'en', $2, $3)", [printingId, card.number, card.printedName ?? null]);
  const itCode = card.itCode ?? (code !== "yugioh" && card.it ? card.number : undefined);
  if (itCode) await one("INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code) VALUES ($1, 'it', $2)", [printingId, itCode]);
  for (const [words, price] of Object.entries(card.versions)) {
    const { finish, edition, detail, size } = versionOf(words);
    await one(
      `WITH new AS (INSERT INTO catalog.printing_variant (printing_id, finish, edition, detail, size) VALUES ($1, $2, $3, $4, $5) RETURNING variant_id)
       INSERT INTO market.price_current (variant_id, source_id, currency, metric, reference_price, captured_on)
       SELECT variant_id, source_id, 'EUR', 'trend', $6, current_date FROM new, ingest.source WHERE code = 'cardmarket' AND $6::numeric IS NOT NULL`,
      [printingId, finish, edition, detail, size, price]);
  }
}

/** A version of a card, with the ids that the operations ask for. */
export type Version = { variantId: string; printingId: string; cardId: string; setId: string; game: string };

/**
 * Finds a version by its code: "LOB-EN005", and for the other games the code of the expansion with the number, "MEW 006" or "fin 115". Without `words` it
 * is the first version of the card. A code that more cards have needs the rarity or the name.
 */
export const findVersion = (code: string, words: string | null = null, { rarity = null, name = null }: { rarity?: string | null; name?: string | null } = {}) => {
  const { finish, edition, detail, size } = words === null ? { finish: null, edition: null, detail: null, size: null } : versionOf(words);
  return {
    values: [code, finish, edition, detail, size, rarity, name],
    text: `
      SELECT DISTINCT ON (p.printing_id) v.variant_id::text AS "variantId", p.printing_id::text AS "printingId", p.card_id::text AS "cardId", p.set_id::text AS "setId", g.code AS game
        FROM catalog.printing p JOIN catalog.game g USING (game_id) JOIN catalog.card_set s USING (set_id) JOIN catalog.card c USING (card_id)
        JOIN catalog.printing_variant v USING (printing_id) LEFT JOIN catalog.rarity r USING (rarity_id)
       WHERE $1 = CASE g.code WHEN 'yugioh' THEN p.collector_number ELSE s.code || ' ' || p.collector_number END
         AND ($2::text IS NULL OR (v.finish, v.edition, v.detail, v.size) = ($2, $3, $4, $5))
         AND ($6::text IS NULL OR r.name = $6) AND ($7::text IS NULL OR c.name = $7)
       ORDER BY p.printing_id, v.variant_id`,
  };
};
/** The only one that was found. */
export function onlyOne(found: Version[], code: string): Version {
  if (found.length !== 1) throw new Error(`${found.length} cards of the tests are "${code}"`);
  return found[0]!;
}
