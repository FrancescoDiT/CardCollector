// The expansions of a list, out or still to come. The filters and the page come first and the places are counted after, only for the rows of the page (WU-49, step 2).
import "server-only";
import type { z } from "zod";
import type { SetRow } from "@/contracts/sets.ts";
import type { Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { isMain } from "../sql/main-sets.ts";
import { setBrief } from "../sql/name.ts";
import { hasWords, setWords } from "../sql/search.ts";
import { listed } from "../sql/sets.ts";
import type { Subject } from "../subject.ts";
import { filledIn, placesIn, progressOf } from "./places.ts";

type Row = z.input<typeof SetRow>;
type Person = Pick<Subject, "userId">;

/** Whether an expansion, a row `s` of a query with its game `g`, is of the chosen game. */
export const inScope = (game: Scope) => (game === null ? sql<boolean>`true` : sql<boolean>`g.code = ${game}`);

/** A row of `catalog.card_set` whose day has come. Without a day it is still to come. */
export const isOut = (set: string) => sql<boolean>`(${sql.ref(`${set}.released_on`)} <= current_date) IS TRUE`;

/** The shape `SetRow` of the contracts, for the rows `s`, `g` and `places` of the query around. */
export const setRow = (person: Person, viewer: Looks) => sql<Row>`${setBrief(viewer, "s")} || jsonb_build_object('logo', s.logo_url IS NOT NULL, 'series', s.series_name,
  'progress', ${progressOf(filledIn(person, "s", "g"), "places")}, 'reminder', EXISTS (SELECT 1 FROM portfolio.set_reminder r WHERE r.user_id = ${person.userId} AND r.set_id = s.set_id))`;

type Which = {
  game: Scope;
  part: "released" | "coming";
  search?: string;
  /** Only the ones with an owned card. */
  ownedOnly?: boolean;
  /** Only the ones that are news for everybody (sql/main-sets.ts), for the overview. */
  mainOnly?: boolean;
};

/** Some rows of a list, from the one after `skip`, and how many there are in all. The newest first, or the closest first with the ones without a day at the end. */
export async function setRows(person: Person, viewer: Looks, { game, part, search = "", ownedOnly = false, mainOnly = false }: Which, size: number, skip = 0): Promise<{ rows: Row[]; total: number }> {
  const order = part === "released" ? sql`s.released_on DESC` : sql`s.released_on`; // no day is last in this order
  const owned = sql`EXISTS (SELECT 1 FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
    WHERE h.user_id = ${person.userId} AND h.quantity > 0 AND p.set_id = s.set_id)`;
  const { rows: [found] } = await sql<{ rows: Row[]; total: number }>`
    WITH chosen AS MATERIALIZED (
      SELECT s.set_id, row_number() OVER (ORDER BY ${order}, s.name, s.set_id) AS at FROM catalog.card_set s JOIN catalog.game g USING (game_id)
       WHERE ${isOut("s")} = ${part === "released"}::boolean AND ${inScope(game)} AND ${listed("s")} AND ${mainOnly ? isMain("s", "g") : sql`true`}
         AND ${hasWords(setWords("s"), search)} AND ${ownedOnly ? owned : sql`true`})
    SELECT (SELECT count(*)::int FROM chosen) AS total,
           (SELECT coalesce(jsonb_agg(${setRow(person, viewer)} ORDER BY page.at), '[]')
              FROM (SELECT * FROM chosen ORDER BY at LIMIT ${size} OFFSET ${skip}) page JOIN catalog.card_set s USING (set_id) JOIN catalog.game g USING (game_id)
             CROSS JOIN LATERAL ${placesIn("s", "g")} places) AS rows`.execute(db);
  return found!;
}
