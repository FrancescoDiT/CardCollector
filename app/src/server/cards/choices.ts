// How many cards are behind each choice of the filters, and what helps when the list is empty (WU-44, steps 4 and 6). One pass over the cards of the person
// writes which filters each row does not pass. So a choice looks at all the filters but its own, and its number is the one of the list after it.
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import * as contracts from "@/contracts/cards.ts";
import { activeFilters, type FilterName, type Filters } from "@/contracts/cards.ts";
import { CardLanguage, Condition, Finish, type Edition } from "@/contracts/values.ts";
import { inScope, type Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { setBrief } from "../sql/name.ts";
import type { Subject } from "../subject.ts";
import { aboutTheCard, hasFree, inCollections, inPlaces, owned, parts } from "./passing.ts";

type Sql = RawBuilder<unknown>;
type Options = z.input<typeof contracts.options.output>;
type Group = z.output<typeof contracts.FilterGroup>;
type Asked = { filters: Filters; game: Scope };

// ---------- one pass over the cards ----------

const BIT = { query: 1, sets: 2, languages: 4, rarities: 8, conditions: 16, finishes: 32 } as const;
type AboutTheCard = keyof typeof BIT;
const isAboutTheCard = (name: string): name is AboutTheCard => name in BIT;

/**
 * Two parts of a query. `part` says of each copy whether it is in a chosen collection and in a chosen place. `card` has the rows `s`, with one bit in `failed` for each
 * filter that the row does not pass, `free_ok` for "has free copies", and `inside` when a copy is in a chosen collection and in a chosen place at once.
 */
function scan(subject: Subject, filters: Filters, among: Sql) {
  const failed = Object.entries(aboutTheCard(filters)).map(([name, passes]) => sql`CASE WHEN ${passes} THEN 0 ELSE ${sql.lit(BIT[name as AboutTheCard])} END`);
  return sql`
    part AS MATERIALIZED (
      SELECT part.holding_id, part.collection, part.place, ${inCollections(filters)} IS TRUE AS in_collections, ${inPlaces(filters)} AS in_places FROM ${parts(subject)}),
    card AS MATERIALIZED (
      SELECT s.*, ${sql.join(failed, sql` + `)} AS failed, s.quantity > s.allocated AS any_free, ${hasFree(filters)} AS free_here,
             ${filters.free ? hasFree(filters) : sql`true`} AS free_ok, kept.inside, kept.in_collections, kept.in_places
        FROM ${owned(subject)}
        JOIN (SELECT holding_id, bool_or(in_collections AND in_places) AS inside, bool_or(in_collections) AS in_collections, bool_or(in_places) AS in_places
                FROM part GROUP BY holding_id) kept USING (holding_id)
       WHERE ${among})`;
}
/** Every filter about the card but this one. */
const others = (name: AboutTheCard) => sql`s.failed & ${sql.lit(63 - BIT[name])} = 0`;

// ---------- the choices ----------

/** The column of `card` with the values of each group. */
const COLUMN = { sets: "set_id", languages: "lang_code", rarities: "rarity_id", conditions: "condition_code", finishes: "finish" } as const;

function countsOf(group: Group, { free }: Filters): Sql {
  if (group === "collections") {
    return sql`
      SELECT 'free', '', count(DISTINCT s.printing_id) FILTER (WHERE s.failed = 0 AND s.inside AND s.free_here)::int FROM card s
      UNION ALL
      SELECT ${group}, part.collection::text, count(DISTINCT s.printing_id)::int FROM card s JOIN part USING (holding_id)
       WHERE s.failed = 0 AND s.free_ok AND part.in_places AND part.collection IS NOT NULL GROUP BY part.collection`;
  }
  // Beside a place "has free copies" is about that place, not about the chosen ones.
  if (group === "places") {
    return sql`
      SELECT ${group}, part.place::text, count(DISTINCT s.printing_id)::int FROM card s JOIN part USING (holding_id)
       WHERE s.failed = 0 AND part.in_collections ${free ? sql`AND s.any_free AND s.place = part.place` : sql``} GROUP BY part.place`;
  }
  // A value that only a card of the chosen game has stays, also with zero.
  const value = sql.ref(`s.${COLUMN[group]}`);
  return sql`
    SELECT ${group}, ${value}::text, count(DISTINCT s.printing_id) FILTER (WHERE ${others(group)} AND s.free_ok AND s.inside)::int
      FROM card s WHERE ${value} IS NOT NULL GROUP BY ${value}`;
}

const BY_GAME = sql`array_position('{yugioh,pokemon,magic}'::text[], g.code)`;

/** The expansions with these ids, by game, from the newest. */
async function sets(viewer: Looks, ids: string[]) {
  const { rows } = await sql<{ set: Omit<NonNullable<Options["sets"]>[number], "cards"> }>`
    SELECT ${setBrief(viewer, "s")} AS set FROM catalog.card_set s JOIN catalog.game g USING (game_id) WHERE s.set_id = ANY (${ids}::bigint[])
     ORDER BY ${BY_GAME}, s.released_on DESC NULLS LAST, s.set_id`.execute(db);
  return rows.map(({ set }) => set);
}

async function rarities(ids: string[]) {
  const { rows } = await sql<Omit<NonNullable<Options["rarities"]>[number], "cards">>`
    SELECT r.rarity_id::text AS "rarityId", g.code AS game, r.name FROM catalog.rarity r JOIN catalog.game g USING (game_id)
     WHERE r.rarity_id = ANY (${ids}::int[]) AND r.code <> 'unknown' ORDER BY ${BY_GAME}, coalesce(r.sort_order, 1), r.name, r.rarity_id`.execute(db);
  return rows;
}

/** The collections that can hold a card of the game: the set decides, and without one the limit to a game. */
async function collections({ userId }: Subject, game: Scope) {
  const { rows } = await sql<Omit<NonNullable<Options["collections"]>["items"][number], "cards">>`
    SELECT c.collection_id AS "collectionId", c.name, coalesce(c.hue, 10) AS hue FROM portfolio.collection c
     WHERE c.user_id = ${userId} AND (${game}::text IS NULL OR CASE
             WHEN c.custom_set_id IS NOT NULL THEN EXISTS (SELECT 1 FROM portfolio.custom_set_card l JOIN catalog.printing p USING (printing_id) JOIN catalog.game g USING (game_id)
                                                            WHERE l.custom_set_id = c.custom_set_id AND g.code = ${game})
             ELSE c.game_id IS NULL OR c.game_id = (SELECT game_id FROM catalog.game WHERE code = ${game}) END)
     ORDER BY c.created_at, c.collection_id`.execute(db);
  return rows;
}

async function places({ userId }: Subject) {
  const { rows } = await sql<Omit<NonNullable<Options["places"]>["items"][number], "cards">>`
    SELECT place_id AS "placeId", name, kind FROM portfolio.place WHERE user_id = ${userId} ORDER BY lower(name), place_id`.execute(db);
  return rows;
}

/** As in the list of the versions of a card (`versionOrder`). */
const EDITIONS: readonly z.output<typeof Edition>[] = ["none", "first", "unlimited", "limited"];

export async function optionsOf(subject: Subject, viewer: Looks, { filters, game }: Asked, asked: readonly Group[]): Promise<Options> {
  const { inGame } = await inScope(game);
  const wanted = [...new Set(asked)];
  const { rows } = await sql<{ group: Group | "free"; value: string; cards: number }>`
    WITH ${scan(subject, filters, inGame)}
    SELECT * FROM (${sql.join(wanted.map((group) => countsOf(group, filters)), sql` UNION ALL `)}) counts ("group", value, cards)`.execute(db);
  const counts = new Map(rows.map(({ group, value, cards }) => [`${group} ${value}`, cards]));
  const cards = (group: Group | "free", value = "") => counts.get(`${group} ${value}`) ?? 0;
  const present = (group: Group) => rows.flatMap((row) => (row.group === group ? row.value : []));
  /** Null for a group that was not asked. */
  const when = async <Rows>(group: Group, read: () => Rows | Promise<Rows>) => (wanted.includes(group) ? read() : null);

  const [ofSets, ofCollections, ofPlaces, ofRarities] = await Promise.all([
    when("sets", () => sets(viewer, present("sets"))), when("collections", () => collections(subject, game)), when("places", () => places(subject)),
    when("rarities", () => rarities(present("rarities"))),
  ]);
  return {
    sets: ofSets?.map((set) => ({ ...set, cards: cards("sets", set.setId) })) ?? null,
    collections: ofCollections && {
      free: cards("free"), none: cards("collections", "0"), items: ofCollections.map((one) => ({ ...one, cards: cards("collections", one.collectionId) })),
    },
    places: ofPlaces && { none: cards("places", "0"), items: ofPlaces.map((one) => ({ ...one, cards: cards("places", one.placeId) })) },
    languages: await when("languages", () => CardLanguage.options.flatMap((lang) => (counts.has(`languages ${lang}`) ? { lang, cards: cards("languages", lang) } : []))),
    rarities: ofRarities?.map((one) => ({ ...one, cards: cards("rarities", one.rarityId) })) ?? null,
    conditions: await when("conditions", () => Condition.options.flatMap((condition) =>
      (counts.has(`conditions ${condition}`) ? { condition, cards: cards("conditions", condition) } : []))),
    finishes: await when("finishes", () => EDITIONS.flatMap((edition) => Finish.options.flatMap((finish) => {
      const value = `${finish}-${edition}`;
      return counts.has(`finishes ${value}`) ? { finish, edition, cards: cards("finishes", value) } : [];
    }))),
  };
}

// ---------- an empty list ----------

/** The cards that pass all the filters but one. Without the places "has free copies" is about any place. */
function without(name: FilterName, { free }: Filters): Sql {
  if (isAboutTheCard(name)) return sql`${others(name)} AND s.free_ok AND s.inside`;
  if (name === "free") return sql`s.failed = 0 AND s.inside`;
  if (name === "collections") return sql`s.failed = 0 AND s.free_ok AND s.in_places`;
  return sql`s.failed = 0 AND s.in_collections ${free ? sql`AND s.any_free` : sql``}`;
}

/** Why nothing passes. It is asked only for an empty list. */
export async function whyEmpty(subject: Subject, { filters, game }: Asked): Promise<z.input<typeof contracts.Empty>> {
  const { inGame } = await inScope(game);
  const active = activeFilters(filters);
  const cards = (condition: Sql) => sql`count(DISTINCT s.printing_id) FILTER (WHERE ${condition})::int`;
  const { rows: [found] } = await sql<{ any: boolean; anyHere: boolean; everywhere: number; back: number[] }>`
    WITH ${scan(subject, filters, sql`true`)}
    SELECT count(*) > 0 AS "any", count(*) FILTER (WHERE ${inGame}) > 0 AS "anyHere", ${cards(sql`s.failed = 0 AND s.free_ok AND s.inside`)} AS everywhere,
           ARRAY[${sql.join(active.map((name) => cards(sql`${inGame} AND ${without(name, filters)}`)))}]::int[] AS back
      FROM card s`.execute(db);
  const { any, anyHere, everywhere, back } = found!;
  if (!any) return { why: "noCards" };
  if (!anyHere) return { why: "noCardsInGame" };
  return { why: "filters", without: active.flatMap((filter, i) => (back[i]! > 0 ? { filter, cards: back[i]! } : [])), everywhere };
}
