// What the panel of Command K finds beside the cards of the catalogue: owned cards, expansions, custom sets and collections.
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type { SetBrief } from "@/contracts/cards-in-common.ts";
import type * as contracts from "@/contracts/catalogue.ts";
import { wordsOf } from "@/lib/words.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { setBrief } from "../sql/name.ts";
import { found, hasWords, literal, setWords } from "../sql/search.ts";
import { listed } from "../sql/sets.ts";
import type { Subject } from "../subject.ts";
import { bestFirst, inScope, type Scope } from "./find.ts";

type Sql = RawBuilder<unknown>;
type PanelCustomSet = z.input<typeof contracts.PanelCustomSet>;
type PanelCollection = z.input<typeof contracts.PanelCollection>;

/** The first owned cards with these words, how many of the chosen game there are, and how many of every game. A withdrawn card is found only here, by who has it. */
export async function ownedFound({ userId }: Subject, viewer: Looks, query: string, game: Scope, limit: number) {
  const { inGame, gameFirst } = await inScope(game);
  const { rows } = await sql<{ id: string; here: number; everywhere: number }>`
    WITH mine AS MATERIALIZED (
      SELECT DISTINCT v.printing_id FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) WHERE h.user_id = ${userId} AND h.quantity > 0)
    SELECT s.printing_id AS id, count(*) FILTER (WHERE ${inGame}) OVER ()::int AS here, count(*) OVER ()::int AS everywhere
      FROM mine JOIN catalog.printing_search s USING (printing_id) WHERE ${found(query)} ORDER BY ${gameFirst}${bestFirst(viewer, query)} LIMIT ${limit}`.execute(db);
  return { ids: rows.map(({ id }) => id), here: rows[0]?.here ?? 0, everywhere: rows[0]?.everywhere ?? 0 };
}

/** Which of these cards the person has. */
export async function ownedAmong({ userId }: Subject, ids: readonly string[]): Promise<Set<string>> {
  const { rows } = await sql<{ id: string }>`
    SELECT DISTINCT v.printing_id AS id FROM catalog.printing_variant v JOIN portfolio.holding h USING (variant_id)
     WHERE v.printing_id = ANY (${ids}::bigint[]) AND h.user_id = ${userId} AND h.quantity > 0`.execute(db);
  return new Set(rows.map(({ id }) => id));
}

/** The chosen game first, then the same code, the start of a name, the newest. */
export async function setsFound(viewer: Looks, query: string, game: Scope, limit: number) {
  const { gameFirst } = await inScope(game);
  const text = wordsOf(query).join(" ");
  const starts = (name: Sql) => sql`replace(catalog.plain(${name}), '-', ' ') LIKE ${`${literal(text)}%`}`;
  const { rows } = await sql<{ set: z.input<typeof SetBrief> }>`
    SELECT ${setBrief(viewer, "s")} AS set FROM catalog.card_set s WHERE ${listed("s")} AND ${hasWords(setWords("s"), query)}
     ORDER BY ${gameFirst}catalog.plain(s.code) = ${text} DESC NULLS LAST,
              ${starts(sql`s.name`)} OR EXISTS (SELECT 1 FROM catalog.card_set_i18n t WHERE t.set_id = s.set_id AND ${starts(sql`t.name`)}) DESC, s.released_on DESC NULLS LAST, s.name, s.set_id
     LIMIT ${limit}`.execute(db);
  return rows.map(({ set }) => set);
}
export async function setsById(viewer: Looks, ids: readonly string[]) {
  const { rows } = await sql<{ set: z.input<typeof SetBrief> }>`SELECT ${setBrief(viewer, "s")} AS set FROM catalog.card_set s WHERE s.set_id = ANY (${ids}::bigint[])`.execute(db);
  return rows.map(({ set }) => set);
}

/** Custom sets and collections are in the order in which they were made. */
async function customSets({ userId }: Subject, which: Sql, limit: number) {
  const { rows } = await sql<PanelCustomSet>`
    SELECT c.custom_set_id AS "customSetId", c.name, (SELECT count(*)::int FROM portfolio.custom_set_card l WHERE l.custom_set_id = c.custom_set_id) AS cards,
           ARRAY(SELECT g.code FROM catalog.game g WHERE EXISTS (SELECT 1 FROM portfolio.custom_set_card l JOIN catalog.printing p USING (printing_id)
                                                                 WHERE l.custom_set_id = c.custom_set_id AND p.game_id = g.game_id)
                 ORDER BY array_position('{yugioh,pokemon,magic}'::text[], g.code)) AS games
      FROM portfolio.custom_set c WHERE c.user_id = ${userId} AND ${which} ORDER BY c.created_at, c.custom_set_id LIMIT ${limit}`.execute(db);
  return rows;
}
export const customSetsFound = (owner: Subject, query: string, limit: number) => customSets(owner, hasWords(sql`c.name`, query), limit);
export const customSetsById = (owner: Subject, ids: readonly string[]) => customSets(owner, sql`c.custom_set_id = ANY (${ids}::bigint[])`, ids.length);

async function collections({ userId }: Subject, which: Sql, limit: number) {
  const { rows } = await sql<PanelCollection>`
    SELECT c.collection_id AS "collectionId", c.name, coalesce(c.hue, 10) AS hue,
           (SELECT coalesce(sum(i.quantity), 0)::int FROM portfolio.collection_item i WHERE i.collection_id = c.collection_id) AS copies
      FROM portfolio.collection c WHERE c.user_id = ${userId} AND ${which} ORDER BY c.created_at, c.collection_id LIMIT ${limit}`.execute(db);
  return rows;
}
export const collectionsFound = (owner: Subject, query: string, limit: number) => collections(owner, hasWords(sql`c.name`, query), limit);
export const collectionsById = (owner: Subject, ids: readonly string[]) => collections(owner, sql`c.collection_id = ANY (${ids}::bigint[])`, ids.length);
