// The expansions that somebody has started, the most complete first (WU-49, step 3). It reads the copies of the person first: counting the filled places set by set takes twice the time.
import "server-only";
import type { z } from "zod";
import type { Progress, SetBrief } from "@/contracts/cards-in-common.ts";
import type { Total } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { setBrief } from "../sql/name.ts";
import { placeKey } from "../sql/places-of-a-set.ts";
import { priceOf, total } from "../sql/price.ts";
import { listed } from "../sql/sets.ts";
import type { Subject } from "../subject.ts";
import { isPlace, placesIn, progressOf } from "./places.ts";

type Started = z.input<typeof SetBrief> & { progress: z.input<typeof Progress> };

/** `mine` has a row for each record of copies, with its set and its place; `started` a row for each set, and `at`, its position in the list. */
const base = async ({ userId }: Pick<Subject, "userId">, game: Scope) => sql`
  mine AS MATERIALIZED (
    SELECT p.set_id, h.variant_id, h.lang_code, h.condition_code, h.quantity, CASE WHEN ${isPlace("p", "g")} THEN ${placeKey("p", "g")} END AS place
      FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) JOIN catalog.game g ON g.game_id = p.game_id
     WHERE h.user_id = ${userId} AND h.quantity > 0 AND ${await ofGame(game)}
  ), started AS MATERIALIZED (
    SELECT s.set_id, m.have, places.known, places.unknown,
           row_number() OVER (ORDER BY m.have::float8 / greatest(places.known + places.unknown, 1) DESC, s.released_on DESC NULLS LAST, s.set_id) AS at
      FROM (SELECT set_id, count(DISTINCT place)::int AS have FROM mine GROUP BY set_id) m JOIN catalog.card_set s USING (set_id) JOIN catalog.game g USING (game_id)
     CROSS JOIN LATERAL ${placesIn("s", "g")} places
     WHERE ${listed("s")})`;
const progress = progressOf(sql`x.have`, "x");

type Page = { items: (Started & { value: z.input<typeof Total> })[]; total: number; unpriced: number };

/** Some rows of the page of the progress, with what the copies of each set are worth. `unpriced` is about all the copies, not only about these rows. */
export async function progressRows(owner: Subject, viewer: Looks, game: Scope, size: number, skip: number): Promise<Page> {
  const worth = total(viewer, sql`m.quantity`, sql`pr.eur`);
  const price = sql`LEFT JOIN LATERAL ${priceOf(owner, sql`m.variant_id`, sql`m.lang_code`, sql`m.condition_code`)} pr ON true`;
  const { rows: [found] } = await sql<Page>`
    WITH ${await base(owner, game)}
    SELECT (SELECT count(*)::int FROM started) AS total,
           (SELECT (${worth} ->> 'unpriced')::int FROM mine m ${price}) AS unpriced,
           (SELECT coalesce(jsonb_agg(${setBrief(viewer, "s")} || jsonb_build_object('progress', ${progress}, 'value', worth.total) ORDER BY x.at), '[]')
              FROM (SELECT * FROM started ORDER BY at LIMIT ${size} OFFSET ${skip}) x JOIN catalog.card_set s USING (set_id)
             CROSS JOIN LATERAL (SELECT ${worth} AS total FROM mine m ${price} WHERE m.set_id = x.set_id) worth) AS items`.execute(db);
  return found!;
}

/** The first rows without the value, for the overview, and how many sets there are in all. The ones with no filled place are left out: only a code that the source does not list any more is owned. */
export async function nearestToComplete(person: Pick<Subject, "userId">, viewer: Looks, game: Scope, size: number): Promise<{ items: Started[]; sets: number }> {
  const { rows: [found] } = await sql<{ items: Started[]; sets: number }>`
    WITH ${await base(person, game)}
    SELECT (SELECT count(*)::int FROM started WHERE have > 0) AS sets,
           (SELECT coalesce(jsonb_agg(${setBrief(viewer, "s")} || jsonb_build_object('progress', ${progress}) ORDER BY x.at), '[]')
              FROM (SELECT * FROM started WHERE have > 0 ORDER BY at LIMIT ${size}) x JOIN catalog.card_set s USING (set_id)) AS items`.execute(db);
  return found!;
}
