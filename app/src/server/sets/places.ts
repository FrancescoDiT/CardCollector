// How many places an expansion has and how many of them are filled, for a row of `catalog.card_set` and one of `catalog.game` in the query around (WU-49, step 2).
// One owned copy fills a place, whatever its version. A copy of a code that the source does not list any more counts when the source lists another one of its place.
import "server-only";
import type { z } from "zod";
import type { Progress } from "@/contracts/cards-in-common.ts";
import { sql } from "../db.ts";
import { placeKey } from "../sql/places-of-a-set.ts";
import type { Subject } from "../subject.ts";

/** Whether the source still lists the place of a printing. A row of `catalog.printing`, with its game. */
export const isPlace = (printing: string, game: string) => {
  const p = (column: string) => sql.ref(`${printing}.${column}`);
  return sql<boolean>`(${p("retired_on")} IS NULL OR EXISTS (
    SELECT 1 FROM catalog.printing same_place WHERE same_place.set_id = ${p("set_id")} AND same_place.retired_on IS NULL AND ${placeKey("same_place", game)} = ${placeKey(printing, game)}))`;
};

/**
 * `known`, the places of the cards that are listed, and `unknown`, the cards that the source counts and does not list. It goes after CROSS JOIN LATERAL.
 * The numbers are counted once for the whole set: place by place, a number that belongs to two cards of Yu-Gi-Oh! would count twice, and a set with a card still to come would look complete.
 */
export const placesIn = (set: string, game: string) => sql`(
  SELECT CASE ${sql.ref(`${game}.code`)} WHEN 'yugioh' THEN count(DISTINCT in_set.card_id) ELSE count(DISTINCT in_set.collector_number) END::int AS known,
         greatest(coalesce(${sql.ref(`${set}.card_count`)}, 0) - count(DISTINCT in_set.collector_number), 0)::int AS unknown
    FROM catalog.printing in_set WHERE in_set.set_id = ${sql.ref(`${set}.set_id`)} AND in_set.retired_on IS NULL)`;

/** The filled places of a set. For many sets it is quicker to start from the copies, as progress.ts does. */
export const filledIn = ({ userId }: Pick<Subject, "userId">, set: string, game: string) => sql<number>`(
  SELECT count(DISTINCT ${placeKey("owned", game)})::int
    FROM catalog.printing owned JOIN catalog.printing_variant v USING (printing_id) JOIN portfolio.holding h USING (variant_id)
   WHERE owned.set_id = ${sql.ref(`${set}.set_id`)} AND h.user_id = ${userId} AND h.quantity > 0 AND ${isPlace("owned", game)})`;

/** The shape `Progress` of the contracts. `places` is the row of `placesIn`. */
export const progressOf = (have: ReturnType<typeof filledIn>, places: string) => {
  const unknown = sql.ref(`${places}.unknown`);
  return sql<z.input<typeof Progress>>`jsonb_build_object('have', ${have}, 'places', ${sql.ref(`${places}.known`)} + ${unknown}, 'unknown', ${unknown})`;
};
