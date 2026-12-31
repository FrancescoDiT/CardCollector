// The places of a set, one for each card to have (WU-47, step 2). They are the same in the list of the collections, in a collection and in the page of a set.
import "server-only";
import type { RawBuilder } from "kysely";
import { sql } from "../db.ts";

type Sql = RawBuilder<unknown>;

/** The place that a printing of an expansion fills: its card in Yu-Gi-Oh!, where one card can have more codes and rarities, its number in the other games. */
export const placeKey = (printing: string, game: string) => {
  const p = (column: string) => sql.ref(`${printing}.${column}`);
  return sql<string>`CASE ${sql.ref(`${game}.code`)} WHEN 'yugioh' THEN 'card ' || ${p("card_id")} ELSE ${p("collector_number")} END`;
};

/** The cards of an expansion, a row of `catalog.card_set`, that the source counts and does not list. Nobody knows which ones they are. */
export const unknownPlaces = (set: string) => sql<number>`(
  SELECT greatest(coalesce(${sql.ref(`${set}.card_count`)}, 0) - count(DISTINCT known.collector_number), 0)::int FROM catalog.printing known
   WHERE known.set_id = ${sql.ref(`${set}.set_id`)} AND known.retired_on IS NULL)`;

/**
 * Every printing that fills a place, for a FROM. `goals` is a query with `goal_id`, `followed_set_id` and `custom_set_id`. The columns of the answer:
 * `goal_id`; `place`, a text; `position`, from 1 without holes; `printing_id` and its `game_id`; `stands`, true for the printing that stands for the place.
 */
export const placesOf = (goals: Sql) => sql`(
  WITH goal AS MATERIALIZED (${goals})
  SELECT x.goal_id, x.place, dense_rank() OVER (PARTITION BY x.goal_id ORDER BY x.first_number, x.place)::int AS position, x.printing_id, x.game_id,
         row_number() OVER (PARTITION BY x.goal_id, x.place ORDER BY x.retired, x.number, x.sort_order NULLS LAST, x.printing_id) = 1 AS stands
    FROM (SELECT q.goal_id, p.printing_id, p.game_id, ${placeKey("p", "g")} AS place, p.retired_on IS NOT NULL AS retired, r.sort_order, p.collector_number COLLATE catalog.by_number AS number,
                 min(p.collector_number COLLATE catalog.by_number) FILTER (WHERE p.retired_on IS NULL) OVER (PARTITION BY q.goal_id, ${placeKey("p", "g")}) AS first_number
            FROM goal q JOIN catalog.printing p ON p.set_id = q.followed_set_id JOIN catalog.game g USING (game_id) LEFT JOIN catalog.rarity r USING (rarity_id)) x
   WHERE x.first_number IS NOT NULL -- a withdrawn printing fills a place, and never makes one
  UNION ALL -- a custom set
  SELECT q.goal_id, l.printing_id::text, row_number() OVER (PARTITION BY q.goal_id ORDER BY l.position, l.printing_id)::int, l.printing_id, p.game_id, true
    FROM goal q JOIN portfolio.custom_set_card l USING (custom_set_id) JOIN catalog.printing p USING (printing_id))`;
