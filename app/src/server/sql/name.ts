// The names of the catalogue: in the language of the interface when the source has them, otherwise in English, always with the language of the text.
import "server-only";
import type { z } from "zod";
import type { SetBrief } from "@/contracts/cards-in-common.ts";
import type { LocalName } from "@/contracts/values.ts";
import { sql } from "../db.ts";
import type { Looks } from "../session.ts";

type Name = z.input<typeof LocalName>;

/** The name of a card. `card` is the name of a row of `catalog.card` in the query around. */
export const cardName = ({ language }: Looks, card: string) => sql<Name>`coalesce(
  (SELECT jsonb_build_object('text', local_name.name, 'lang', local_name.lang_code) FROM catalog.card_i18n local_name
    WHERE local_name.card_id = ${sql.ref(`${card}.card_id`)} AND local_name.lang_code = ${language}),
  jsonb_build_object('text', ${sql.ref(`${card}.name`)}, 'lang', 'en'))`;

/** The same name in the other language of the interface. Null when the card has none, or the same one. */
export const otherName = (viewer: Looks, card: string) => sql<Name | null>`(
  SELECT CASE WHEN here.name ->> 'text' <> there.name ->> 'text' THEN there.name END
    FROM (SELECT ${cardName(viewer, card)} AS name) here, (SELECT ${cardName({ ...viewer, language: viewer.language === "it" ? "en" : "it" }, card)} AS name) there)`;

/** The same for a row of `catalog.card_set`. */
export const setName = ({ language }: Pick<Looks, "language">, set: string) => sql<Name>`coalesce(
  (SELECT jsonb_build_object('text', local_name.name, 'lang', local_name.lang_code) FROM catalog.card_set_i18n local_name
    WHERE local_name.set_id = ${sql.ref(`${set}.set_id`)} AND local_name.lang_code = ${language}),
  jsonb_build_object('text', ${sql.ref(`${set}.name`)}, 'lang', 'en'))`;

/** An expansion in few words, the shape `SetBrief` of the contracts. Its code is in capital letters, as on the card: the source writes the ones of Magic in small letters. */
export const setBrief = (viewer: Looks, set: string) => {
  const of = (column: string) => sql.ref(`${set}.${column}`);
  return sql<z.input<typeof SetBrief>>`jsonb_build_object(
    'setId', ${of("set_id")}::text, 'game', (SELECT code FROM catalog.game WHERE game_id = ${of("game_id")}), 'code', upper(${of("code")}),
    'name', ${setName(viewer, set)}, 'releasedOn', ${of("released_on")}, 'symbol', ${of("icon_url")} IS NOT NULL)`;
};
