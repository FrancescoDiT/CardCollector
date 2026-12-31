// The lines of the bell that are not prices: the expansions and, for the administrator, the new accounts (WU-49, step 8). A list and its number read the same rows, so they always agree.
import "server-only";
import type { z } from "zod";
import type { SetBrief } from "@/contracts/cards-in-common.ts";
import type { AccountNotice, SetNotice } from "@/contracts/notices.ts";
import type { Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Viewer } from "../session.ts";
import { inScope, isOut } from "../sets/rows.ts";
import { isMain } from "../sql/main-sets.ts";
import { setBrief } from "../sql/name.ts";
import { listed } from "../sql/sets.ts";
import type { Subject } from "../subject.ts";

const MOST = 60;
/** A release this near is `coming`, the next ones only have a place among the announced ones. */
const SOON = sql`current_date + 14`;

type Line = z.input<typeof SetNotice>;
type Lines = { released: Line[]; coming: Line[]; announced: Line[]; followed: Line[] };

/**
 * The part `line` of a query, with a row for each expansion in the bell and the list where it is. The notice of a set is the one of its moment, so one that was announced and is out
 * by now has no old line. A set without a saved notice counts as read. A switch that is off, or a kind of Magic that is no news, leaves only what has a reminder.
 */
const lines = ({ userId }: Subject, { settings }: Viewer, game: Scope) => {
  const off = Object.entries(settings).filter(([key, value]) => key.startsWith("notice.") && value === false).map(([key]) => key);
  // Pokémon has one switch, because a source lists its sets only when they are out.
  const itsSwitch = sql`'notice.' || g.code || CASE WHEN moment.out OR g.code = 'pokemon' THEN '.released' ELSE '.announced' END`;
  return sql`line AS MATERIALIZED (
    SELECT s.set_id, s.name, abs(s.released_on - current_date) AS days, n.created_at, place.list, state.unread AND place.list <> 'followed' AS unread
      FROM catalog.card_set s JOIN catalog.game g USING (game_id)
     CROSS JOIN LATERAL (SELECT ${isOut("s")} AS out) moment
      LEFT JOIN portfolio.set_notification n ON n.user_id = ${userId} AND n.set_id = s.set_id AND n.kind = CASE WHEN moment.out THEN 'released' ELSE 'announced' END
      LEFT JOIN portfolio.set_reminder r ON r.user_id = ${userId} AND r.set_id = s.set_id
     CROSS JOIN LATERAL (SELECT n.set_id IS NOT NULL AND n.read_at IS NULL AS unread, ${isMain("s", "g")} AND ${itsSwitch} <> ALL (${off}::text[]) AS wanted) state
     CROSS JOIN LATERAL (SELECT CASE
           WHEN moment.out THEN CASE WHEN (state.wanted OR r.set_id IS NOT NULL) AND (s.released_on >= current_date - 30 OR state.unread) THEN 'released' END
           WHEN state.wanted AND s.released_on <= ${SOON} THEN 'coming'
           WHEN state.wanted AND (state.unread OR n.created_at >= now() - interval '30 days') THEN 'announced'
           WHEN r.set_id IS NOT NULL THEN 'followed' END AS list) place
     WHERE place.list IS NOT NULL AND ${inScope(game)} AND ${listed("s")})`;
};
const unread = sql<number>`(SELECT count(*)::int FROM line WHERE unread)`;

type SetsInBell = Lines & { unread: number; next: z.input<typeof SetBrief> | null };

/** The four lists, 60 lines at most for each. The unread ones are chosen first, then the newest. Then the closest day goes first, back or ahead. */
export async function setsInBell(person: Subject, viewer: Viewer, game: Scope): Promise<SetsInBell> {
  const { rows: [found] } = await sql<{ unread: number; lines: Partial<Lines> | null; next: SetsInBell["next"] }>`
    WITH ${lines(person, viewer, game)}, chosen AS (
      SELECT *, row_number() OVER (PARTITION BY list ORDER BY unread DESC, CASE WHEN list = 'announced' THEN created_at END DESC, days, name, set_id) AS at FROM line)
    SELECT ${unread} AS unread,
           (SELECT jsonb_object_agg(l.list, l.lines) FROM (
              SELECT c.list, jsonb_agg(jsonb_build_object(
                       'key', jsonb_build_object('kind', CASE c.list WHEN 'released' THEN 'released' ELSE 'announced' END, 'setId', c.set_id::text), 'unread', c.unread, 'set', ${setBrief(viewer, "s")})
                       ORDER BY c.days, c.name, c.set_id) AS lines
                FROM chosen c JOIN catalog.card_set s USING (set_id) WHERE c.at <= ${MOST} GROUP BY c.list) l) AS lines,
           (SELECT CASE WHEN s.released_on > ${SOON} THEN ${setBrief(viewer, "s")} END FROM catalog.card_set s JOIN catalog.game g USING (game_id)
             WHERE s.released_on > current_date AND ${inScope(game)} AND ${isMain("s", "g")} AND ${listed("s")} ORDER BY s.released_on, s.name, s.set_id LIMIT 1) AS next`.execute(db);
  return { released: [], coming: [], announced: [], followed: [], ...found!.lines, unread: found!.unread, next: found!.next };
}

export async function unreadSets(person: Subject, viewer: Viewer, game: Scope): Promise<number> {
  const { rows: [found] } = await sql<{ unread: number }>`WITH ${lines(person, viewer, game)} SELECT ${unread} AS unread`.execute(db);
  return found!.unread;
}

// ---------- the new accounts ----------

type NewAccounts = { registered: z.input<typeof AccountNotice>[]; unread: number };

/** The accounts of the last 30 days and the ones still to read, the newest first. The query looks at the role again, and does not trust what the program knows of who is asking. */
export async function newAccounts({ userId, administrator }: Viewer): Promise<NewAccounts> {
  if (!administrator) return { registered: [], unread: 0 };
  const { rows } = await sql<{ userId: string; name: string; at: Date; unread: boolean; total: number }>`
    SELECT u.user_id::text AS "userId", u.username AS name, u.created_at AS at, u.created_at > r.seen_until AS unread, (count(*) FILTER (WHERE u.created_at > r.seen_until) OVER ())::int AS total
      FROM portfolio.app_user u CROSS JOIN auth.registration r
     WHERE u.deleted_at IS NULL AND NOT u.is_admin AND (u.created_at > r.seen_until OR u.created_at > now() - interval '30 days')
       AND EXISTS (SELECT 1 FROM portfolio.app_user a WHERE a.user_id = ${userId} AND a.is_admin)
     ORDER BY u.created_at DESC, u.user_id DESC LIMIT ${MOST}`.execute(db);
  return {
    registered: rows.map(({ userId: id, name, at, unread }) => ({ key: { kind: "registered", userId: id }, unread, name, registeredAt: at.toISOString() })),
    unread: rows[0]?.total ?? 0,
  };
}
