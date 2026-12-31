// A card in few words, written once, so it has the same name, code, number, rarity and picture in a list, in a binder, in a notice and in a file (WU-43, step 4).
// `printing` is always the name of a row of `catalog.printing` in the query around, for example "p".
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type { PrintingBrief, Tells } from "@/contracts/cards-in-common.ts";
import type { CardLanguage } from "@/contracts/values.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { cardName, setBrief } from "./name.ts";

type Sql = RawBuilder<unknown>;

// ---------- number and code ----------

/**
 * The number as the source writes it. In Pokémon a number of only digits has the total of its set, with as many digits. In Magic the import adds "-old" to the number
 * of a withdrawn card when another one has it now, and no screen shows it. `of` is the row of `catalog.printing`, `set` the one of `catalog.card_set`, `game` the one of `catalog.game`.
 */
export function numberOf(of: string, set: string, game: string) {
  const number = sql.ref(`${of}.collector_number`);
  const total = sql`${sql.ref(`${set}.card_count_official`)}::text`;
  return sql`CASE WHEN ${sql.ref(`${game}.code`)} = 'magic' THEN split_part(${number}, '-old', 1)
    WHEN ${sql.ref(`${game}.code`)} = 'pokemon' AND ${sql.ref(`${set}.card_count_official`)} > 0 AND ${number} ~ '^[0-9]+$'
      THEN ${number} || '/' || lpad(${total}, greatest(length(${number}), length(${total})), '0')
    ELSE ${number} END`;
}
/** Of the games where the code does not depend on the language: "MEW 199/165", "FIN 115". */
const setAndNumber = (of: string, set: string, game: string) => sql`concat_ws(' ', upper(${sql.ref(`${set}.code`)}), ${numberOf(of, set, game)})`;

/** The code printed on the card in one language, for who has that card in hand. Null when nobody knows it: then the usual one is `code` of `printingBrief`, or `codeFor`. */
export const codeIn = (printing: string, lang: Sql) => sql<string | null>`(
  SELECT CASE code_game.code WHEN 'yugioh' THEN code_text.printed_code ELSE ${setAndNumber(printing, "code_set", "code_game")} END
    FROM catalog.printing_i18n code_text, catalog.card_set code_set, catalog.game code_game
   WHERE code_text.printing_id = ${sql.ref(`${printing}.printing_id`)} AND code_text.lang_code = ${lang} AND code_text.printed_code IS NOT NULL
     AND code_set.set_id = ${sql.ref(`${printing}.set_id`)} AND code_game.game_id = ${sql.ref(`${printing}.game_id`)})`;

/**
 * The code to write. In Yu-Gi-Oh! it depends on the language: it is the one of the first of `langs` that somebody has read, or the one of the source.
 * `printing`, `set` and `game` are rows of the query around.
 */
export const codeFor = (printing: string, set: string, game: string, langs: Sql[]) => {
  const read = (lang: Sql) => sql`(SELECT local_code.printed_code FROM catalog.printing_i18n local_code
     WHERE local_code.printing_id = ${sql.ref(`${printing}.printing_id`)} AND local_code.lang_code = ${lang}), `;
  return sql<string>`CASE ${sql.ref(`${game}.code`)} WHEN 'yugioh' THEN coalesce(${sql.join(langs.map(read), sql``)}${sql.ref(`${printing}.collector_number`)})
    ELSE ${setAndNumber(printing, set, game)} END`;
};

/** Another card of the set has the same code in another rarity, so the screen writes the rarity too. It happens only in Yu-Gi-Oh!, and the withdrawn cards count. */
export const rarityTells = (printing: string) => {
  const of = (column: string) => sql.ref(`${printing}.${column}`);
  return sql<boolean>`(${of("game_id")} = (SELECT game_id FROM catalog.game WHERE code = 'yugioh') AND EXISTS (
    SELECT 1 FROM catalog.printing twin WHERE twin.set_id = ${of("set_id")} AND twin.collector_number = ${of("collector_number")} AND twin.rarity_id IS DISTINCT FROM ${of("rarity_id")}))`;
};

// ---------- what a row is about ----------

/** In which languages the picture is looked for: the first one that has it is shown. `code` is the language of a copy: its code comes before the one of the interface. */
export type RowOf = { picture: (viewer: Looks) => Sql[]; code?: Sql };

/** Everywhere but in the two cases below. */
const usual: RowOf = { picture: ({ language }) => [sql`${language}`, sql`'en'`] };
/** A copy that somebody owns, by its language. When the row has more languages and `lang` is only the one of the picture, `code` is null. */
export const ofCopy = (lang: Sql, code = lang): RowOf => ({ picture: ({ language }) => [lang, sql`${language}`, sql`'en'`], code });
/** A card still to get: a missing place, a row of a checklist, a card of a custom set, a wish, an alert. `wished` is the language that a wish asks for. */
export const toGet = (wished: Sql = sql`NULL`): RowOf => ({ picture: ({ cardLanguage }) => [wished, sql`${cardLanguage}`, sql`'en'`] });

// ---------- picture ----------

const picture = (printing: string, languages: Sql[]) => sql`(
  SELECT jsonb_build_object('lang', face.lang_code) FROM catalog.printing_i18n face, (SELECT ARRAY[${sql.join(languages)}]::text[] AS wanted) o
   WHERE face.printing_id = ${sql.ref(`${printing}.printing_id`)} AND face.lang_code = ANY (o.wanted)
     AND coalesce(face.image_large_url, face.image_small_url) IS NOT NULL
   ORDER BY array_position(o.wanted, face.lang_code) LIMIT 1)`;

/** The languages that have a picture. */
export const pictureLanguages = (printing: string) => sql<z.input<typeof CardLanguage>[]>`ARRAY(
  SELECT face.lang_code FROM catalog.printing_i18n face
   WHERE face.printing_id = ${sql.ref(`${printing}.printing_id`)} AND coalesce(face.image_large_url, face.image_small_url) IS NOT NULL ORDER BY face.lang_code)`;

// ---------- the card ----------

/** The shape `PrintingBrief` of the contracts. */
export const printingBrief = (viewer: Looks, printing: string, row: RowOf = usual) => {
  const of = (column: string) => sql.ref(`${printing}.${column}`);
  return sql<z.input<typeof PrintingBrief>>`(
    SELECT jsonb_build_object(
             'printingId', ${of("printing_id")}::text, 'cardId', ${of("card_id")}::text, 'game', brief_game.code, 'name', ${cardName(viewer, "brief_card")}, 'set', ${setBrief(viewer, "brief_set")},
             'number', ${numberOf(printing, "brief_set", "brief_game")},
             'code', ${codeFor(printing, "brief_set", "brief_game", [...(row.code ? [row.code] : []), sql`${viewer.language}`])},
             'rarity', (SELECT jsonb_build_object('code', brief_rarity.code, 'name', brief_rarity.name, 'tier', coalesce(brief_rarity.sort_order, 1))
                          FROM catalog.rarity brief_rarity WHERE brief_rarity.rarity_id = ${of("rarity_id")} AND brief_rarity.code <> 'unknown'),
             'picture', ${picture(printing, row.picture(viewer))})
      FROM catalog.game brief_game, catalog.card brief_card, catalog.card_set brief_set
     WHERE brief_game.game_id = ${of("game_id")} AND brief_card.card_id = ${of("card_id")} AND brief_set.set_id = ${of("set_id")})`;
};

// ---------- the same card, the same picture ----------

/** The ids of all that is the same card as this one, itself too: `o.card_id IN ${sameCards(…)}`. The source of Pokémon gives a card of its own to each printing, so there it is the same English name. */
export const sameCards = (cardId: Sql) => sql`(
  SELECT ${cardId}::bigint AS card_id
   UNION
  SELECT twin.card_id FROM catalog.card one JOIN catalog.game ON game.game_id = one.game_id AND game.code = 'pokemon' JOIN catalog.card twin ON twin.game_id = one.game_id AND twin.name = one.name
   WHERE one.card_id = ${cardId})`;

/** The address of the picture, whatever language a pocket shows: the English one, otherwise the first that there is. Without any, what has the same set and number. */
const sameFace = sql`coalesce(
  (SELECT coalesce(face.image_large_url, face.image_small_url) AS address FROM catalog.printing_i18n face
    WHERE face.printing_id = p.printing_id AND coalesce(face.image_large_url, face.image_small_url) IS NOT NULL ORDER BY face.lang_code <> 'en', face.lang_code LIMIT 1),
  p.set_id || ' ' || p.collector_number)`;

/**
 * What to write on some versions to tell them from the others with the same picture. `among` is a query with the `variant_id` of everything that is in the same binder.
 * Only the versions of the same cards are compared: with all of them it takes half a second. A version that needs nothing is not in the answer.
 */
export async function tellsOf(q: Reader, variantIds: readonly string[], among: Sql): Promise<Map<string, z.input<typeof Tells>>> {
  const { rows } = await sql<{ variantId: string; tells: z.input<typeof Tells> }>`
    WITH near AS MATERIALIZED (
      SELECT v.variant_id, p.printing_id, p.card_id, upper(s.code) AS set_code, p.collector_number AS number, ${sameFace} AS face
        FROM (SELECT DISTINCT variant_id FROM (${among}) inside) a JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set s USING (set_id)
       WHERE p.card_id IN (SELECT mine.card_id FROM catalog.printing_variant JOIN catalog.printing mine USING (printing_id) WHERE variant_id = ANY (${variantIds}::bigint[]))
    ), told AS (
      SELECT DISTINCT a.variant_id, CASE WHEN a.printing_id = b.printing_id THEN 'version' WHEN a.set_code IS DISTINCT FROM b.set_code THEN 'set'
                                         WHEN a.number <> b.number THEN 'number' ELSE 'rarity' END AS tells
        FROM near a JOIN near b ON b.card_id = a.card_id AND b.face = a.face AND b.variant_id <> a.variant_id WHERE a.variant_id = ANY (${variantIds}::bigint[]))
    SELECT variant_id AS "variantId", array_agg(tells ORDER BY array_position('{set,number,rarity,version}'::text[], tells)) AS tells FROM told GROUP BY variant_id`.execute(q);
  return new Map(rows.map(({ variantId, tells }) => [variantId, tells]));
}
