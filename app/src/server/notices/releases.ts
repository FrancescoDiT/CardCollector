// The releases of the calendar: the ones to come, and those of the last 12 months (WU-49, steps 9 and 10).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/notices.ts";
import type { Game } from "@/contracts/values.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { placesIn } from "../sets/places.ts";
import { isOut } from "../sets/rows.ts";
import { isMain } from "../sql/main-sets.ts";
import { setName } from "../sql/name.ts";
import { listed } from "../sql/sets.ts";

type GameCode = z.output<typeof Game>;

/** Whether an expansion, a row `s` with its game `g`, is in the calendar. A set without a date has no day to be on. */
const inCalendar = sql<boolean>`(s.released_on >= current_date - interval '12 months' AND ${isMain("s", "g")} AND ${listed("s")})`;

/** How many releases each game puts inside, always for the three games and in the usual order. */
export async function releaseCounts(): Promise<z.input<typeof contracts.calendar.output>["games"]> {
  const { rows } = await sql<{ game: GameCode; sets: number; coming: number }>`
    SELECT g.code AS game, count(s.set_id)::int AS sets, count(s.set_id) FILTER (WHERE NOT ${isOut("s")})::int AS coming
      FROM catalog.game g LEFT JOIN catalog.card_set s ON s.game_id = g.game_id AND ${inCalendar} GROUP BY g.game_id ORDER BY array_position('{yugioh,pokemon,magic}'::text[], g.code)`.execute(db);
  return rows;
}

/** A release as the text of the calendar needs it. The days are "20261224", and `changedAt` is "20261224T063000Z". */
export type Release = {
  setId: string; game: GameCode; code: string | null; name: string;
  day: string;
  /** The end of an event of a whole day is the first day after it. */
  dayAfter: string;
  out: boolean;
  cards: number;
  changedAt: string;
};

/** The oldest first. */
export async function releasesOf(games: readonly GameCode[], language: Looks["language"]): Promise<Release[]> {
  const { rows } = await sql<Release>`
    SELECT s.set_id::text AS "setId", g.code AS game, upper(s.code) AS code, ${setName({ language }, "s")} ->> 'text' AS name,
           to_char(s.released_on, 'YYYYMMDD') AS day, to_char(s.released_on + 1, 'YYYYMMDD') AS "dayAfter", ${isOut("s")} AS out, places.known + places.unknown AS cards,
           to_char(s.updated_at AT TIME ZONE 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') AS "changedAt"
      FROM catalog.card_set s JOIN catalog.game g USING (game_id) CROSS JOIN LATERAL ${placesIn("s", "g")} places
     WHERE g.code = ANY (${games}::text[]) AND ${inCalendar} ORDER BY s.released_on, s.name, s.set_id`.execute(db);
  return rows;
}
