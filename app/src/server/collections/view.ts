// What is inside a collection, in one of its orders. Three light queries read it, and TypeScript puts it together: a join of a large collection with its pockets or
// with its places is a search that takes seconds when PostgreSQL believes that the collection has one card (WU-47, step 3).
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type { BinderOrder } from "@/contracts/collections.ts";
import type { Game } from "@/contracts/values.ts";
import { wordsOf } from "@/lib/words.ts";
import type { Scope } from "../catalogue/find.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { setName } from "../sql/name.ts";
import { placesOf } from "../sql/places-of-a-set.ts";
import { priceOf } from "../sql/price.ts";
import { found, setWords } from "../sql/search.ts";
import type { Subject } from "../subject.ts";
import { rowOf, type Collection } from "./limits.ts";
import { positions, type Goal } from "./moves.ts";

type Sql = RawBuilder<unknown>;
export type Order = z.output<typeof BinderOrder>;
type GameCode = z.output<typeof Game>;

/** A version inside, with all its copies. */
export type Card = {
  v: string;
  printing: string;
  game: GameCode;
  copies: number;
  /** Its records of `holding`, the best condition first. */
  kinds: string[];
  /** The record with the most copies. */
  main: string;
  /** In the order of arrival, from 1: its pocket until somebody moves a card. */
  turn: number;
  /** The search finds it. */
  found: boolean;
};
/** A place of the set to complete. `printing` stands for it, `printings` are all the ones that fill it. */
export type Place = { position: number; game: GameCode; printing: string; printings: string[]; found: boolean };

// ---------- orders, for the cards inside and for the free ones ----------

/**
 * The expansions of some cards, with a name to sort by and the words of a search. They are few, and both take a while for each card. `sets` is a query with their ids. It is
 * the body of a part `expansion` with one row, and `itsExpansion` finds there the one of each card: a join with many rows compared each card with each expansion.
 */
export const expansionsOf = (viewer: Looks, sets: Sql) => sql`(
  SELECT jsonb_object_agg(e.set_id, jsonb_build_array(catalog.sort_key(${setName(viewer, "e")} ->> 'text'), catalog.plain(${setWords("e")}))) AS by_id
    FROM catalog.card_set e WHERE e.set_id = ANY (ARRAY(SELECT DISTINCT x.set_id FROM (${sets}) x)))`;
/** For a `FROM` with a row `c`: its expansion `e`, with `by_name` and `words`. */
export const itsExpansion = sql`CROSS JOIN LATERAL (
  SELECT (x.one ->> 0) COLLATE "C" AS by_name, x.one ->> 1 AS words FROM (SELECT (SELECT by_id FROM expansion) -> c.set_id::text AS one) x) e`;

/**
 * What comes after ORDER BY for a row `c` with the columns of its printing, `s` of `catalog.printing_search` and, for the numbers, `e` of `expansionsOf`.
 * The number of a card of Yu-Gi-Oh! with more codes in its expansion is the lowest one, so the card has one place.
 */
export const sortedBy = ({ language }: Looks) => {
  const name = sql`${language === "it" ? sql`s.order_it` : sql`s.order_en`} NULLS LAST`;
  const lowest = sql`CASE WHEN c.game = 'yugioh' THEN coalesce((SELECT min(twin.collector_number COLLATE catalog.by_number) FROM catalog.printing twin
    WHERE twin.set_id = c.set_id AND twin.card_id = c.card_id AND twin.retired_on IS NULL), c.collector_number) ELSE c.collector_number END COLLATE catalog.by_number`;
  return { name, number: sql`e.by_name, c.set_id, ${lowest}, c.collector_number COLLATE catalog.by_number` };
};

/** The words of a search on a row `s`. With an expansion to complete its own name and code would find every card, and otherwise the names of the expansion `e` count too. */
export const searched = (search: string, { set, code }: Pick<Collection, "set" | "code">) => found(search, set ? { oneSet: code } : { extra: sql`e.words` });
export const hasWords = (search: string) => wordsOf(search).length > 0;

// ---------- the three queries ----------

type Asked = { order: Order; search?: string };

/** Every version inside, sorted by value, name, number or last arrival. The order by hand and the one of a set need the pockets and the places too: see `inOrder`. */
async function cardsIn(q: Reader, owner: Subject, viewer: Looks, collection: Collection, { order, search = "" }: Asked): Promise<Card[]> {
  const { name, number } = sortedBy(viewer);
  const looks = hasWords(search);
  const withSets = order === "number" || (looks && !collection.set);
  const by = { hand: sql``, value: sql`price.eur DESC NULLS LAST, ${name}, `, name: sql`${name}, `, number: sql`${number}, `, recent: sql`c.last DESC, ${name}, ` }[order];
  const { rows } = await sql<Card>`
    WITH kind AS MATERIALIZED (
      SELECT i.holding_id, i.quantity, i.added_at, h.variant_id, h.lang_code, h.condition_code, v.printing_id
        FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id) WHERE i.collection_id = ${collection.id}
    ), card AS MATERIALIZED (
      SELECT m.*, p.set_id, p.card_id, p.collector_number, g.code AS game
        FROM (SELECT k.variant_id, k.printing_id, sum(k.quantity)::int AS copies, min(k.added_at) AS first, max(k.added_at) AS last,
                     array_agg(k.holding_id::text ORDER BY d.sort_order, k.holding_id) AS kinds, (array_agg(k.holding_id ORDER BY k.quantity DESC, d.sort_order, k.holding_id))[1] AS main
                FROM kind k JOIN market.card_condition d USING (condition_code) GROUP BY k.variant_id, k.printing_id) m
        JOIN catalog.printing p USING (printing_id) JOIN catalog.game g USING (game_id)
    ) ${withSets ? sql`, expansion AS MATERIALIZED ${expansionsOf(viewer, sql`SELECT set_id FROM card`)}` : sql``}
    SELECT c.variant_id::text AS v, c.printing_id::text AS printing, c.game, c.copies, c.kinds, c.main::text AS main,
           ${looks ? sql`coalesce(${searched(search, collection)}, false)` : sql`true`} AS found,
           row_number() OVER (ORDER BY c.first, c.collector_number COLLATE catalog.by_number, c.variant_id)::int AS turn
      FROM card c LEFT JOIN catalog.printing_search s USING (printing_id) ${withSets ? itsExpansion : sql``}
           ${order === "value" ? sql`JOIN portfolio.holding main ON main.holding_id = c.main
             LEFT JOIN LATERAL ${priceOf(owner, sql`main.variant_id`, sql`main.lang_code`, sql`main.condition_code`)} price ON true` : sql``}
     ORDER BY ${by} c.variant_id`.execute(q);
  return rows;
}

/** The places of the set in their order. The search looks at the printing that stands for each one. */
export async function placesIn(q: Reader, viewer: Looks, goal: Goal & { code: string | null }, search = ""): Promise<Place[]> {
  if (!goal.set && !goal.custom) return [];
  const looks = hasWords(search);
  const { rows } = await sql<Place>`
    WITH place AS MATERIALIZED (SELECT * FROM ${placesOf(sql`SELECT 1 AS goal_id, k.followed_set_id, k.custom_set_id FROM ${rowOf(goal)} k`)} t)
    , standing AS MATERIALIZED (SELECT t.position, p.printing_id, p.set_id, p.game_id FROM place t JOIN catalog.printing p USING (printing_id) WHERE t.stands)
    ${looks && !goal.set ? sql`, expansion AS MATERIALIZED ${expansionsOf(viewer, sql`SELECT set_id FROM standing`)}` : sql``}
    , filled AS MATERIALIZED (SELECT position, array_agg(printing_id::text ORDER BY printing_id) AS printings FROM place GROUP BY position)
    SELECT c.position, g.code AS game, c.printing_id::text AS printing, f.printings, ${looks ? sql`coalesce(${searched(search, goal)}, false)` : sql`true`} AS found
      FROM standing c JOIN filled f USING (position) JOIN catalog.game g USING (game_id)
           ${looks ? sql`LEFT JOIN catalog.printing_search s USING (printing_id)` : sql``} ${looks && !goal.set ? itsExpansion : sql``}
     ORDER BY c.position`.execute(q);
  return rows;
}

// ---------- one order ----------

/** A card and the place where it goes in the set. */
export type Placed = { card: Card; at: number };

/**
 * The cards in the order of the places. Of two versions of a card of a custom set the first that came in fills the place, and the other goes after the last place, or
 * it would move the cards that follow. In an expansion they stay together. A card without a place, that the source has withdrawn, is last.
 */
export function inPlaces(cards: readonly Card[], places: readonly Place[], custom: boolean): Placed[] {
  const at = new Map(places.flatMap(({ position, printings }) => printings.map((printing) => [printing, position] as const)));
  const placeOf = ({ printing }: Card) => at.get(printing) ?? Infinity;
  if (!custom) return cards.map((card) => ({ card, at: placeOf(card) })).sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
  const filled = new Set<string>();
  return cards
    .toSorted((a, b) => a.turn - b.turn)
    .map((card) => {
      const second = filled.has(card.printing);
      filled.add(card.printing);
      return { card, at: placeOf(card) + (second ? places.length : 0) };
    })
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
}

/**
 * What a collection has, in one order: the one function for its pages, its table, "Keep this order", the first list of a new custom set (WU-48, step 2) and the end of a
 * custom set (step 8). So what is kept is what was on the screen. `places` is empty without a set to complete.
 */
export async function inOrder(q: Reader, owner: Subject, viewer: Looks, collection: Collection, asked: Asked & { places?: Place[] }) {
  // One after the other inside a transaction: it has one connection
  const cards = await cardsIn(q, owner, viewer, collection, asked);
  const pockets = await positions(q, collection.id);
  const places = asked.places ?? (asked.order === "number" ? await placesIn(q, viewer, collection, asked.search) : []);
  if (asked.order === "hand") cards.sort((a, b) => pockets.get(a.v)! - pockets.get(b.v)!);
  const placed = asked.order === "number" && places.length > 0 ? inPlaces(cards, places, collection.custom !== null) : null;
  return { cards: placed ? placed.map(({ card }) => card) : cards, pockets, places, placed };
}

/** The places of the chosen game that no card inside fills. */
export function emptyPlaces(places: readonly Place[], cards: readonly Card[], game: Scope): Place[] {
  const inside = new Set(cards.map(({ printing }) => printing));
  return places.filter((place) => (game === null || place.game === game) && !place.printings.some((printing) => inside.has(printing)));
}
