// What a collection takes: every card, those of one game, of one expansion or of one custom set (WU-47, step 1).
import "server-only";
import type { z } from "zod";
import type { Takes } from "@/contracts/collections.ts";
import { sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { customSetBrief } from "./custom-sets.ts";
import { setBrief } from "./name.ts";

/**
 * Whether some limits take a card. `limits` is the name of a row with `game_id`, `followed_set_id` and `custom_set_id`: a collection, or limits that are not saved.
 * `printing` is the one of a row of `catalog.printing`. The trigger `check_collection_item` has the same rule and the last word. A custom set is known only by its id
 * here, so one that comes from the browser is read first with its owner.
 */
export const takes = (limits: string, printing: string) => {
  const [k, p] = [(column: string) => sql.ref(`${limits}.${column}`), (column: string) => sql.ref(`${printing}.${column}`)];
  return sql<boolean>`((${k("game_id")} IS NULL OR ${k("game_id")} = ${p("game_id")}) AND (${k("followed_set_id")} IS NULL OR ${k("followed_set_id")} = ${p("set_id")})
    AND (${k("custom_set_id")} IS NULL OR EXISTS (
      SELECT 1 FROM portfolio.custom_set_card on_list WHERE on_list.custom_set_id = ${k("custom_set_id")} AND on_list.printing_id = ${p("printing_id")})))`;
};

/** The shape `Takes` of the contracts, for the same row of limits. */
export const takesBrief = (viewer: Looks, limits: string) => {
  const k = (column: string) => sql.ref(`${limits}.${column}`);
  return sql<z.input<typeof Takes>>`CASE
    WHEN ${k("followed_set_id")} IS NOT NULL THEN (
      SELECT jsonb_build_object('kind', 'set', 'set', ${setBrief(viewer, "limit_set")}) FROM catalog.card_set limit_set WHERE limit_set.set_id = ${k("followed_set_id")})
    WHEN ${k("custom_set_id")} IS NOT NULL THEN (
      SELECT jsonb_build_object('kind', 'customSet', 'customSet', ${customSetBrief("limit_list")}) FROM portfolio.custom_set limit_list WHERE limit_list.custom_set_id = ${k("custom_set_id")})
    WHEN ${k("game_id")} IS NOT NULL THEN jsonb_build_object('kind', 'game', 'game', (SELECT code FROM catalog.game WHERE game_id = ${k("game_id")}))
    ELSE '{"kind": "all"}' END`;
};
