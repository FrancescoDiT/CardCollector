// What the rule of due.ts looks at, from the log, the database and the folder of the prices.
import { sql, type Reader } from "@/server/db.ts";
import type { Facts, Run } from "./due.ts";
import { nameOf, savedFiles } from "./prices/files.ts";
import { linkedGames } from "./prices/prices.ts";

export async function readFacts(db: Reader): Promise<Facts> {
  const { rows: runs } = await sql<Run>`
    SELECT DISTINCT ON (r.source_id, r.job, r.file, r.good) s.code AS source, r.job, r.file, r.good, r.started_at AS "startedAt", r.finished_at AS "finishedAt"
      FROM (SELECT *, CASE WHEN job = 'prices' THEN source_version || '/' || (stats ->> 'game') END AS file, status <> 'failed' AS good
              FROM ingest.sync_run WHERE status <> 'running') r LEFT JOIN ingest.source s USING (source_id)
     ORDER BY r.source_id, r.job, r.file, r.good, r.started_at DESC`.execute(db);
  // Ten quiet minutes, or somebody who registers a box of old cards would have their days computed again after each card.
  const { rows: [others] } = await sql<Pick<Facts, "now" | "databaseSince" | "pastDays">>`
    SELECT now() AS now, pg_postmaster_start_time() AS "databaseSince",
           EXISTS (SELECT 1 FROM portfolio.app_user u
                    WHERE (u.value_running_from IS NOT NULL OR u.value_due_from < current_date)
                      AND NOT EXISTS (SELECT 1 FROM portfolio.change c WHERE c.user_id = u.user_id AND c.made_at > now() - interval '10 minutes')) AS "pastDays"`.execute(db);
  return { ...others!, runs, files: (await savedFiles()).map(nameOf), linked: await linkedGames(db) };
}
