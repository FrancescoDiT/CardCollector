// The page of an expansion without its cards (WU-49, step 4).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/sets.ts";
import { db, sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { setName } from "../sql/name.ts";
import type { Subject } from "../subject.ts";
import { placesIn } from "./places.ts";
import { setRow } from "./rows.ts";

type Facts = z.input<typeof contracts.one.output>;

/** What the pages of the expansions can open. The app has no digital sets, so for a person they do not exist. */
export async function isSet(q: Reader, setId: string) {
  return (await sql`SELECT 1 FROM catalog.card_set WHERE set_id = ${setId} AND NOT is_digital`.execute(q)).rows.length > 0;
}

/**
 * How many codes an old Yu-Gi-Oh! set prints, and how they begin. Most of its cards have two or more, and the codes begin in more than one way. Either condition alone also
 * finds sets where nearly every card has one code: a structure deck with a token, a recent box where a few cards have two.
 */
const codes = sql<Facts["codes"]>`(
  SELECT jsonb_build_object('count', count(DISTINCT p.collector_number),
                            'prefixes', (array_agg(DISTINCT regexp_replace(p.collector_number, '[0-9]+$', '') COLLATE "C"))[1:20])
    FROM catalog.printing p WHERE p.set_id = s.set_id AND p.retired_on IS NULL AND g.code = 'yugioh'
  HAVING 2 * count(DISTINCT p.collector_number) >= 3 * count(DISTINCT p.card_id) AND count(DISTINCT regexp_replace(p.collector_number, '[0-9]+$', '')) > 1)`;

/** Null when there is no such set. */
export async function factsOf(person: Subject, viewer: Looks, setId: string): Promise<Facts | null> {
  const { rows: [found] } = await sql<{ facts: Facts; name: Facts["name"]; other: Facts["name"] }>`
    SELECT ${setName({ language: viewer.language === "it" ? "en" : "it" }, "s")} AS other,
           ${setRow(person, viewer)} || jsonb_build_object(
             'type', CASE WHEN g.code = 'magic' THEN s.set_type END, 'printedTotal', CASE WHEN s.card_count_official > 0 AND s.card_count_official < s.card_count THEN s.card_count_official END,
             'codes', ${codes},
             'collections', (SELECT coalesce(jsonb_agg(jsonb_build_object('collectionId', k.collection_id::text, 'name', k.name, 'hue', coalesce(k.hue, 10)) ORDER BY k.created_at, k.collection_id), '[]')
                               FROM portfolio.collection k WHERE k.user_id = ${person.userId} AND k.followed_set_id = s.set_id)) AS facts
      FROM catalog.card_set s JOIN catalog.game g USING (game_id) CROSS JOIN LATERAL ${placesIn("s", "g")} places WHERE s.set_id = ${setId} AND NOT s.is_digital`.execute(db);
  if (!found) return null;
  const { facts, other } = found;
  return { ...facts, otherName: other.text === facts.name.text ? null : other };
}
