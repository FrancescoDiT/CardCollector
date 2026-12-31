// How many cards of a custom set a person has, wherever the copies are (WU-48, step 2). The places are the ones of the collections, so every page counts the same.
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type * as contracts from "@/contracts/custom-sets.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { customSetBrief } from "../sql/custom-sets.ts";
import { placesOf } from "../sql/places-of-a-set.ts";
import { priceOf, total } from "../sql/price.ts";
import { printingBrief, toGet } from "../sql/printing.ts";
import { hasWords } from "../sql/search.ts";
import type { Subject } from "../subject.ts";

type Sql = RawBuilder<unknown>;

/**
 * The places of some custom sets, each with the owned copies of its card. `sets` is a query with their `custom_set_id`. One look for each place is faster than all the
 * owned cards once, and ARRAY makes PostgreSQL start from the versions of the card, whatever it believes about how many cards the person has.
 */
const ownedPlaces = ({ userId }: Subject, sets: Sql) => sql`
  SELECT t.goal_id AS custom_set_id, t.position, t.printing_id, coalesce(o.copies, 0) AS copies
    FROM ${placesOf(sql`SELECT s.custom_set_id AS goal_id, NULL::bigint AS followed_set_id, s.custom_set_id FROM (${sets}) s`)} t
    LEFT JOIN LATERAL (
      SELECT sum(h.quantity)::int AS copies FROM portfolio.holding h
       WHERE h.user_id = ${userId} AND h.quantity > 0
         AND h.variant_id = ANY (ARRAY(SELECT v.variant_id FROM catalog.printing_variant v WHERE v.printing_id = t.printing_id))) o ON true`;

/** The price in `eur` of the cheapest version of a card, null without a price. It goes after LATERAL. */
export const cheapestOf = (owner: Subject, printing: Sql) => sql`(
  SELECT min(version_price.eur) AS eur FROM catalog.printing_variant one_version LEFT JOIN LATERAL ${priceOf(owner, sql`one_version.variant_id`)} version_price ON true
   WHERE one_version.printing_id = ${printing})`;

/** The whole list of a set in its order, with the owned copies of each card. */
export async function wholeList(q: Reader, owner: Subject, customSetId: string): Promise<{ printingId: string; copies: number }[]> {
  const { rows } = await sql<{ printingId: string; copies: number }>`
    SELECT t.printing_id::text AS "printingId", t.copies FROM (${ownedPlaces(owner, sql`SELECT ${customSetId}::bigint AS custom_set_id`)}) t ORDER BY t.position`.execute(q);
  return rows;
}

type Row = z.input<typeof contracts.list.output>["customSets"][number];

/** The custom sets of a person that the filters choose, in the order they were made, or only some of them. A game chooses the sets, and never changes their numbers. */
export async function customSetsOf(
  owner: Subject, viewer: Looks, { game, search, ownedOnly }: z.output<typeof contracts.list.input>, customSetIds: readonly string[] | null = null,
): Promise<Row[]> {
  const withGame = game === null ? sql`true` : sql`EXISTS (
    SELECT 1 FROM portfolio.custom_set_card l JOIN catalog.printing p USING (printing_id) WHERE l.custom_set_id = c.custom_set_id AND ${await ofGame(game)})`;
  const { rows } = await sql<{ row: Row }>`
    WITH chosen AS MATERIALIZED (
      SELECT c.* FROM portfolio.custom_set c
       WHERE c.user_id = ${owner.userId} AND (${customSetIds}::bigint[] IS NULL OR c.custom_set_id = ANY (${customSetIds}::bigint[]))
         AND ${hasWords(sql`concat_ws(' ', c.name, c.description)`, search)} AND ${withGame}
    ), place AS MATERIALIZED (${ownedPlaces(owner, sql`SELECT custom_set_id FROM chosen`)}
    ), counted AS (
      SELECT custom_set_id, count(*)::int AS cards, count(*) FILTER (WHERE copies > 0)::int AS owned FROM place GROUP BY custom_set_id
    ), first AS (
      SELECT t.custom_set_id, jsonb_agg(${printingBrief(viewer, "p", toGet())} ORDER BY t.position) AS top
        FROM place t JOIN catalog.printing p USING (printing_id) WHERE t.position <= 3 GROUP BY t.custom_set_id)
    SELECT ${customSetBrief("c")} || jsonb_build_object('cards', coalesce(n.cards, 0), 'owned', coalesce(n.owned, 0), 'top', coalesce(f.top, '[]')) AS row
      FROM chosen c LEFT JOIN counted n USING (custom_set_id) LEFT JOIN first f USING (custom_set_id)
     WHERE ${ownedOnly ? sql`n.owned > 0` : sql`true`} ORDER BY c.created_at, c.custom_set_id`.execute(db);
  return rows.map(({ row }) => row);
}

type One = z.input<typeof contracts.one.output>;

/** A set without its cards. Null when the person has no such set. */
export async function oneCustomSet(owner: Subject, viewer: Looks, customSetId: string): Promise<One | null> {
  type Rest = Pick<One, "description" | "cards" | "owned" | "value" | "cost" | "collections">;
  const { rows: [found] } = await sql<Rest & { brief: Pick<One, "customSetId" | "name" | "games">; made: Date }>`
    WITH chosen AS MATERIALIZED (SELECT c.* FROM portfolio.custom_set c WHERE c.custom_set_id = ${customSetId} AND c.user_id = ${owner.userId})
    , place AS MATERIALIZED (${ownedPlaces(owner, sql`SELECT custom_set_id FROM chosen`)})
    SELECT ${customSetBrief("c")} AS brief, coalesce(c.description, '') AS description, c.created_at AS made,
           (SELECT count(*)::int FROM place) AS cards, (SELECT count(*)::int FROM place WHERE copies > 0) AS owned,
           (SELECT ${total(viewer, sql`h.quantity`, sql`price.eur`)}
              FROM portfolio.holding h LEFT JOIN LATERAL ${priceOf(owner, sql`h.variant_id`, sql`h.lang_code`, sql`h.condition_code`)} price ON true
             WHERE h.user_id = ${owner.userId} AND h.quantity > 0
               AND h.variant_id = ANY (ARRAY(SELECT v.variant_id FROM place JOIN catalog.printing_variant v USING (printing_id) WHERE copies > 0))) AS value,
           (SELECT ${total(viewer, sql`1`, sql`cheapest.eur`)} FROM place CROSS JOIN LATERAL ${cheapestOf(owner, sql`place.printing_id`)} cheapest WHERE copies = 0) AS cost,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('collectionId', k.collection_id::text, 'name', k.name, 'hue', coalesce(k.hue, 10), 'have', (
                     SELECT count(*) FROM place WHERE printing_id IN (
                       SELECT v.printing_id FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id)
                        WHERE i.collection_id = k.collection_id))) ORDER BY k.created_at, k.collection_id), '[]')
              FROM portfolio.collection k WHERE k.custom_set_id = c.custom_set_id) AS collections
      FROM chosen c`.execute(db);
  if (!found) return null;
  const { brief, made, ...rest } = found;
  return { ...brief, ...rest, createdAt: made.toISOString() };
}
