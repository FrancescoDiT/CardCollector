// The notices of the expansions, one statement for the three games and for everybody (WU-49, step 7). The daily job calls it after the sources were read.
import "server-only";
import { sql, type Reader } from "../db.ts";
import { isMain } from "../sql/main-sets.ts";

/**
 * Writes what has happened since the last run that went well, and answers how many notices are new. `since` is its start, and null the first time: then nothing is news. Twice the same
 * run writes nothing more, and a run that failed is covered by the next one.
 */
export async function writeSetNotices(db: Reader, since: string | null): Promise<number> {
  const { numAffectedRows } = await sql`
    INSERT INTO portfolio.set_notification (user_id, set_id, kind)
    SELECT u.user_id, s.set_id, n.kind
      FROM (SELECT coalesce(${since}::timestamptz, now()) AS since) last
     CROSS JOIN catalog.card_set s
      JOIN catalog.game g USING (game_id)
     CROSS JOIN LATERAL (VALUES
            ('announced', g.code <> 'pokemon' AND s.first_seen_at > last.since AND (s.released_on > current_date OR s.released_on IS NULL)),
            ('released', s.released_on BETWEEN current_date - 30 AND current_date AND (s.released_on > last.since::date OR s.first_seen_at > last.since))) AS n (kind, due)
      JOIN portfolio.app_user u ON u.deleted_at IS NULL
      LEFT JOIN portfolio.set_reminder r ON r.user_id = u.user_id AND r.set_id = s.set_id
     WHERE n.due AND NOT s.is_digital
       AND EXISTS (SELECT 1 FROM catalog.card_set o WHERE o.game_id = s.game_id AND o.first_seen_at <= last.since) -- the first load of a game is no news
       AND (n.kind = 'released' AND r.set_id IS NOT NULL
            OR ${isMain("s", "g")} AND (u.ui_settings -> ('notice.' || g.code || '.' || n.kind)) IS DISTINCT FROM 'false'::jsonb) -- as JSON, or one broken value would stop it for everybody
    ON CONFLICT DO NOTHING`.execute(db);
  return Number(numAffectedRows ?? 0);
}
