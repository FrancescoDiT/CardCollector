import "server-only";
import { sql } from "../db.ts";

/**
 * Whether the app lists an expansion, a row of `catalog.card_set`. It leaves out the digital ones, and the ones of Magic that are out and have no card: all their
 * cards exist only in another language, or are in other expansions by now (WU-49, step 2).
 */
export const listed = (set: string) => {
  const of = (column: string) => sql.ref(`${set}.${column}`);
  return sql<boolean>`(NOT ${of("is_digital")} AND (${of("card_count")} = 0 AND ${of("released_on")} <= current_date AND ${of("game_id")} = (SELECT game_id FROM catalog.game WHERE code = 'magic')
    AND NOT EXISTS (SELECT 1 FROM catalog.printing listed_card WHERE listed_card.set_id = ${of("set_id")} AND listed_card.retired_on IS NULL)) IS NOT TRUE)`;
};
