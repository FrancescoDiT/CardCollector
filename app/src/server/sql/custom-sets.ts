import "server-only";
import type { z } from "zod";
import type { CustomSetBrief } from "@/contracts/cards-in-common.ts";
import { sql } from "../db.ts";

/** A custom set in few words, the shape `CustomSetBrief` of the contracts, for a row of `portfolio.custom_set`. The games are always in the same order. */
export const customSetBrief = (customSet: string) => {
  const of = (column: string) => sql.ref(`${customSet}.${column}`);
  return sql<z.input<typeof CustomSetBrief>>`jsonb_build_object('customSetId', ${of("custom_set_id")}::text, 'name', ${of("name")}, 'games', to_jsonb(ARRAY(
    SELECT list_game.code FROM catalog.game list_game
     WHERE EXISTS (SELECT 1 FROM portfolio.custom_set_card listed JOIN catalog.printing listed_card USING (printing_id)
                    WHERE listed.custom_set_id = ${of("custom_set_id")} AND listed_card.game_id = list_game.game_id)
     ORDER BY array_position('{yugioh,pokemon,magic}'::text[], list_game.code))))`;
};
