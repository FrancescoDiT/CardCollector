// Finds cards in the whole catalogue: how many, and the ids of some of them in order. Withdrawn cards stay out: only who owns one still sees it.
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type { Game } from "@/contracts/values.ts";
import { bareCode, wordsOf } from "@/lib/words.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { gameIds } from "../sql/games.ts";
import { found, literal, wholeCode } from "../sql/search.ts";

type Sql = RawBuilder<unknown>;
export type Scope = z.output<typeof Game> | null;

/** A row `s` is of the chosen game, always true when none is chosen. And what goes at the start of an ORDER BY to have the cards of that game first. */
export async function inScope(game: Scope): Promise<{ inGame: Sql; gameFirst: Sql }> {
  if (!game) return { inGame: sql`true`, gameFirst: sql`` };
  const id = (await gameIds())[game];
  return { inGame: sql`s.game_id = ${id}`, gameFirst: sql`s.game_id <> ${id}, ` };
}

/**
 * How well a row `s` of `catalog.printing_search` answers a query, to sort by. First the same name or the same code, then the start of a name, the start of
 * a code by its number, the start of a word, the rest. Cards that are equal go by name, then by number.
 */
export function bestFirst({ language }: Looks, query: string): Sql {
  const words = wordsOf(query);
  const name = literal(words.join(" "));
  const code = wholeCode(query);
  // "4/102" keeps its total, which is in the words too.
  const start = words.length === 1 && /^[0-9]+\/[0-9]+$/.test(words[0]!) ? words[0]! : bareCode(words.map((word) => word.split("/")[0]).join(""));
  const rank = sql`CASE
    WHEN s.words LIKE ${`%\t${name}\t%`} ${code ? sql`OR s.words ~ ${code}` : sql``} THEN '0' WHEN s.words LIKE ${`%\t${name}%`} THEN '1'
    ${start ? sql`WHEN s.words LIKE ${`%\r${start}%`} THEN '2' || s.order_number` : sql``} WHEN s.words LIKE ${`% ${name}%`} THEN '3' ELSE '4' END COLLATE "C"`;
  return sql`${rank}, ${language === "it" ? sql`s.order_it` : sql`s.order_en`}, s.order_number, s.printing_id`;
}

type Wanted = {
  query: string;
  game: Scope;
  /** The other games are only counted. Otherwise they come after the chosen one. */
  alone?: boolean;
  /** Another condition on `s`. */
  among?: Sql;
  limit: number;
  offset?: number;
};
export type Found = { here: number; everywhere: number; ids: string[] };

type Row = { here: number; everywhere: number; id: string | null };
const together = (rows: Row[]): Found => ({ here: rows[0]!.here, everywhere: rows[0]!.everywhere, ids: rows.flatMap(({ id }) => id ?? []) });

/** By name or by code. The lines are read twice, because PostgreSQL reads them with more processes only when they are not kept in a part of the query. */
export async function find(viewer: Looks, { query, game, alone = false, among = sql`true`, limit, offset = 0 }: Wanted): Promise<Found> {
  const { inGame, gameFirst } = await inScope(game);
  const all = sql`${found(query)} AND ${among} AND NOT s.is_retired`;
  const { rows } = await sql<Row>`
    SELECT t.here, t.everywhere, h.printing_id AS id
      FROM (SELECT count(*) FILTER (WHERE ${inGame})::int AS here, count(*)::int AS everywhere FROM catalog.printing_search s WHERE ${all}) t
      LEFT JOIN (SELECT o.printing_id, row_number() OVER () AS at
                   FROM (SELECT s.printing_id FROM catalog.printing_search s WHERE ${all} AND ${alone ? inGame : sql`true`}
                          ORDER BY ${alone ? sql`` : gameFirst}${bestFirst(viewer, query)} LIMIT ${limit} OFFSET ${offset}) o) h ON true
     ORDER BY h.at`.execute(db);
  return together(rows);
}

/** What the words find only with the help of the expansion, of the rarity or of the artist, from the oldest expansion. */
export async function findAround({ query, game, limit }: { query: string; game: Scope; limit: number }): Promise<Found> {
  const { inGame, gameFirst } = await inScope(game);
  const all = sql`${found(query, { extra: sql`s.details` })} AND NOT ${found(query)} AND NOT s.is_retired`;
  const { rows } = await sql<Row>`
    SELECT t.here, t.everywhere, h.printing_id AS id
      FROM (SELECT count(*) FILTER (WHERE ${inGame})::int AS here, count(*)::int AS everywhere FROM catalog.printing_search s WHERE ${all}) t
      LEFT JOIN (SELECT o.printing_id, row_number() OVER () AS at
                   FROM (SELECT s.printing_id FROM catalog.printing_search s JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set e ON e.set_id = p.set_id WHERE ${all}
                          ORDER BY ${gameFirst}e.released_on NULLS LAST, e.set_id, s.order_number, s.printing_id LIMIT ${limit}) o) h ON true
     ORDER BY h.at`.execute(db);
  return together(rows);
}
