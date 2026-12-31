// The covers of the collections, and the numbers of one of them (WU-47, step 5).
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type { Progress } from "@/contracts/cards-in-common.ts";
import type * as contracts from "@/contracts/collections.ts";
import type { Scope } from "../catalogue/find.ts";
import { db, sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { placesOf, unknownPlaces } from "../sql/places-of-a-set.ts";
import { priceOf, total } from "../sql/price.ts";
import { ofCopy, printingBrief } from "../sql/printing.ts";
import { takes, takesBrief } from "../sql/takes.ts";
import type { Subject } from "../subject.ts";
import { copiesFor } from "./drawn.ts";
import { canHold, ofGame, rowOf, type Collection } from "./limits.ts";
import type { Goal } from "./moves.ts";
import { emptyPlaces, inOrder, type Place } from "./view.ts";

type Sql = RawBuilder<unknown>;
type Cover = z.input<typeof contracts.Cover>;

/** The records `i` inside some collections, each with its card `p` and the price of one copy. `among` is a query with their ids. */
const copiesInside = (owner: Subject, among: Sql) => sql`(${among}) k JOIN portfolio.collection_item i USING (collection_id) JOIN portfolio.holding h USING (holding_id)
  JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
  LEFT JOIN LATERAL ${priceOf(owner, sql`h.variant_id`, sql`h.lang_code`, sql`h.condition_code`)} price ON true`;

/** The three most precious cards of each collection, each picture once: a query with `collection_id` and `top`. `inside` has a row for each record, with its card, `lang_code` and `eur`. */
const topCards = (viewer: Looks, inside: Sql) => sql`
  SELECT t.collection_id, jsonb_agg(${printingBrief(viewer, "p", ofCopy(sql`t.lang_code`))} ORDER BY t.at) AS top
    FROM (SELECT x.*, row_number() OVER (PARTITION BY x.collection_id ORDER BY x.eur DESC NULLS LAST, r.sort_order DESC NULLS LAST, x.printing_id) AS at
            FROM (SELECT DISTINCT ON (collection_id, printing_id) collection_id, printing_id, rarity_id, lang_code, eur
                    FROM ${inside} ORDER BY collection_id, printing_id, eur DESC NULLS LAST, lang_code) x
            LEFT JOIN catalog.rarity r USING (rarity_id)) t JOIN catalog.printing p USING (printing_id) WHERE t.at <= 3 GROUP BY t.collection_id`;

/**
 * The covers of the collections that can hold a card of the chosen game, in the order they were made, or only of some of them. They count only the cards and the places of
 * that game. Other domains use it too: the overview (WU-51), a deleted account (WU-53).
 */
export async function covers(owner: Subject, viewer: Looks, game: Scope, collectionIds: readonly string[] | null = null): Promise<Cover[]> {
  const { rows } = await sql<Cover>`
    WITH chosen AS MATERIALIZED (
      SELECT k.*, k.collection_id AS goal_id FROM portfolio.collection k
       WHERE k.user_id = ${owner.userId} AND (${collectionIds}::bigint[] IS NULL OR k.collection_id = ANY (${collectionIds}::bigint[])) AND ${await canHold(game)}
    ), inside AS MATERIALIZED (
      SELECT i.collection_id, i.quantity, h.lang_code, p.printing_id, p.rarity_id, price.eur FROM ${copiesInside(owner, sql`SELECT collection_id FROM chosen`)} WHERE ${await ofGame(game)}
    ), totals AS (
      SELECT collection_id, sum(quantity)::int AS copies, ${total(viewer, sql`quantity`, sql`eur`)} AS value FROM inside GROUP BY collection_id
    ), top AS (${topCards(viewer, sql`inside`)}
    ), place AS ( -- the hash table of IN compares each place once. A join would compare it with every card
      SELECT p.goal_id, p.place, bool_or((p.goal_id, p.printing_id) IN (SELECT collection_id, printing_id FROM inside)) AS filled
        FROM ${placesOf(sql`SELECT goal_id, followed_set_id, custom_set_id FROM chosen WHERE followed_set_id IS NOT NULL OR custom_set_id IS NOT NULL`)} p
       WHERE ${await ofGame(game)} GROUP BY p.goal_id, p.place
    ), places AS (SELECT goal_id, count(*)::int AS places, count(*) FILTER (WHERE filled)::int AS have FROM place GROUP BY goal_id)
    SELECT k.collection_id::text AS "collectionId", k.name, coalesce(k.hue, 10) AS hue, ${takesBrief(viewer, "k")} AS takes, coalesce(t.copies, 0) AS copies,
           coalesce(t.value, '{"value": "0.00", "priced": 0, "unpriced": 0}') AS value, coalesce(c.top, '[]') AS top,
           CASE WHEN k.followed_set_id IS NOT NULL OR k.custom_set_id IS NOT NULL THEN
             jsonb_build_object('have', coalesce(q.have, 0), 'places', coalesce(q.places, 0) + coalesce(u.unknown, 0), 'unknown', coalesce(u.unknown, 0)) END AS progress
      FROM chosen k LEFT JOIN totals t USING (collection_id) LEFT JOIN top c USING (collection_id) LEFT JOIN places q USING (goal_id)
      LEFT JOIN LATERAL (SELECT ${unknownPlaces("s")} AS unknown FROM catalog.card_set s WHERE s.set_id = k.followed_set_id) u ON true
     ORDER BY k.created_at, k.collection_id`.execute(db);
  return rows;
}

/** The cover with other limits, that nobody has saved: the copies that would stay, and how many would leave. */
export async function coverWith(owner: Subject, viewer: Looks, collectionId: string, goal: Goal) {
  const { rows: [cover] } = await sql<z.input<typeof contracts.preview.output>>`
    WITH inside AS MATERIALIZED (
      SELECT i.collection_id, i.quantity, h.lang_code, p.printing_id, p.rarity_id, price.eur, ${takes("wanted", "p")} AS stays
        FROM ${copiesInside(owner, sql`SELECT ${collectionId}::bigint AS collection_id`)} CROSS JOIN ${rowOf(goal)} wanted
    ), stays AS (SELECT * FROM inside WHERE stays)
    SELECT coalesce(sum(quantity) FILTER (WHERE stays), 0)::int AS copies, coalesce(sum(quantity) FILTER (WHERE NOT stays), 0)::int AS leaving,
           coalesce((SELECT top FROM (${topCards(viewer, sql`stays`)}) t), '[]') AS top FROM inside`.execute(db);
  return cover!;
}

// ---------- one collection ----------

type One = z.input<typeof contracts.one.output>;
const progress = (places: readonly Place[], have: ReadonlySet<string>, unknown: number): z.input<typeof Progress> => ({
  have: places.filter(({ printings }) => printings.some((printing) => have.has(printing))).length, places: places.length + unknown, unknown,
});

/** The page of a collection without its cards. What the list says of it is said here with the same places. */
export async function oneCollection(q: Reader, owner: Subject, viewer: Looks, collection: Collection, game: Scope): Promise<One> {
  const here = await ofGame(game);
  type Head = Pick<One, "collectionId" | "name" | "hue" | "takes" | "description" | "place" | "fits" | "free" | "value"> & { createdAt: Date; unknown: number | null };
  const { rows: [head] } = await sql<Head>`
    SELECT k.collection_id::text AS "collectionId", k.name, coalesce(k.hue, 10) AS hue, ${takesBrief(viewer, "k")} AS takes, ${await canHold(game)} AS fits,
           coalesce(k.description, '') AS description, k.created_at AS "createdAt",
           (SELECT jsonb_build_object('placeId', l.place_id::text, 'name', l.name, 'kind', l.kind) FROM portfolio.place l WHERE l.place_id = k.place_id) AS place,
           (SELECT coalesce(sum(h.quantity - h.allocated), 0)::int FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
             WHERE h.user_id = k.user_id AND h.quantity > h.allocated AND ${here} AND ${takes("k", "p")}) AS free,
           (SELECT ${unknownPlaces("s")} FROM catalog.card_set s WHERE s.set_id = k.followed_set_id) AS unknown,
           (SELECT ${total(viewer, sql`i.quantity`, sql`price.eur`)} FROM ${copiesInside(owner, sql`SELECT ${collection.id}::bigint AS collection_id`)} WHERE ${here}) AS value
      FROM portfolio.collection k WHERE k.collection_id = ${collection.id}`.execute(q);
  const { cards, places } = await inOrder(q, owner, viewer, collection, { order: "number" });
  const { unknown, createdAt, ...rest } = head!;
  const shown = cards.filter((card) => game === null || card.game === game);
  const copies = (list: typeof cards) => list.reduce((sum, card) => sum + card.copies, 0);
  const printings = new Set(cards.map(({ printing }) => printing));
  const wanted = places.filter((place) => game === null || place.game === game);
  const waiting = await copiesFor(q, owner, emptyPlaces(places, cards, game));
  return {
    ...rest, createdAt: createdAt.toISOString(), copies: copies(shown), cards: new Set(shown.map(({ printing }) => printing)).size,
    games: (["yugioh", "pokemon", "magic"] as const).map((one) => ({ game: one, copies: copies(cards.filter((card) => card.game === one)) })),
    goal: collection.set || collection.custom ? {
      progress: rest.fits ? progress(wanted, printings, unknown ?? 0) : { have: 0, places: 0, unknown: 0 }, whole: progress(places, printings, unknown ?? 0),
      fillable: [...waiting.values()].filter(({ free }) => free !== null).length, elsewhere: [...waiting.values()].filter(({ elsewhere }) => elsewhere !== null).length,
    } : null,
  };
}

/** Owned and assigned copies of each game, and the value of the ones in collections. */
export async function poolOf(owner: Subject, viewer: Looks, game: Scope): Promise<z.input<typeof contracts.pool.output>> {
  const { rows: [all] } = await sql<z.input<typeof contracts.pool.output>>`
    WITH mine AS MATERIALIZED (
      SELECT h.variant_id, h.lang_code, h.condition_code, h.quantity, h.allocated, p.game_id
        FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) WHERE h.user_id = ${owner.userId} AND h.quantity > 0)
    SELECT (SELECT jsonb_agg(jsonb_build_object('game', g.code, 'owned', coalesce(o.owned, 0), 'assigned', coalesce(o.assigned, 0))
                             ORDER BY array_position('{yugioh,pokemon,magic}'::text[], g.code))
              FROM catalog.game g LEFT JOIN (SELECT game_id, sum(quantity) AS owned, sum(allocated) AS assigned FROM mine GROUP BY game_id) o USING (game_id)) AS games,
           (SELECT ${total(viewer, sql`p.allocated`, sql`price.eur`)} FROM mine p LEFT JOIN LATERAL ${priceOf(owner, sql`p.variant_id`, sql`p.lang_code`, sql`p.condition_code`)} price ON true
             WHERE p.allocated > 0 AND ${await ofGame(game)}) AS inside`.execute(db);
  return all!;
}
