// What does not work on the server (WU-54, steps 9 and 10). The bell of the administrator and `node jobs.js status` read the same lines.
import "server-only";
import { statfs } from "node:fs/promises";
import type { z } from "zod";
import { ServerPart, type Problem } from "@/contracts/health.ts";
import { sql, type Reader } from "../db.ts";

/**
 * `work` has one row for each source, job and game of the log, by the rule of src/jobs/due.ts. `fails`: the last run that ended has failed and still counts,
 * also while the next try is at work. `since`: when the trouble of now began.
 */
export const work = sql`
  run AS (     -- "checks": how many good \`sets\` the source had until this run. "checksNow": until now, without the one whose work is not over yet
    SELECT source_id, job, stats->>'game' AS game, status, started_at, finished_at,
           count(*) FILTER (WHERE job = 'sets' AND status IN ('ok', 'partial')) OVER (PARTITION BY source_id ORDER BY started_at, sync_run_id) AS checks,
           count(*) FILTER (WHERE job = 'sets' AND status IN ('ok', 'partial')) OVER (PARTITION BY source_id)
             - max((status = 'running' AND job <> 'sets')::int) OVER (PARTITION BY source_id) AS "checksNow"
      FROM ingest.sync_run
  ), ended AS (     -- "again": the trouble of the run before goes on. A good \`sets\` between the two that did not need this work ends it
    SELECT *, status = 'failed' AND lag(status) OVER w = 'failed' AND checks <= lag(checks) OVER w + 1 AS again
      FROM run WHERE status <> 'running' WINDOW w AS (PARTITION BY source_id, job, game ORDER BY started_at)
  ), work AS (
    SELECT source_id, job, game, max(finished_at) FILTER (WHERE status <> 'failed') AS "lastGood",
           max(started_at) FILTER (WHERE status = 'failed') = max(started_at) AND max(checks) >= max("checksNow") AS fails,
           max(started_at) FILTER (WHERE status = 'failed' AND again IS NOT TRUE) AS since
      FROM ended GROUP BY source_id, job, game
  )`;

type Line = Omit<z.input<typeof Problem>, "lastGood"> & { lastGood: Date | null };

/** What was never tried has no line, so a computer without the daily programs shows at most the one of the disk. In the order of `ServerPart`. */
export async function linesOf(db: Reader): Promise<Line[]> {
  const { rows } = await sql<Line>`
    WITH ${work}, stopped AS (
      SELECT max(started_at) AS "lastGood" FROM ingest.sync_run WHERE job IN ('value', 'alerts', 'notices', 'cleanup') HAVING max(started_at) < now() - interval '3 days'
    ), line AS (
      SELECT CASE WHEN c.game IS NOT NULL THEN 'catalogue' WHEN w.job = 'restore_test' THEN 'restoreTest' ELSE w.job END AS part, coalesce(c.game, w.game) AS game, w."lastGood", w.fails, w.since
        FROM work w LEFT JOIN ingest.source s USING (source_id)
        LEFT JOIN (VALUES ('ygoprodeck', 'yugioh'), ('yugipedia', 'yugioh'), ('tcgdex', 'pokemon'), ('scryfall', 'magic')) c (code, game) USING (code)
       WHERE c.game IS NOT NULL OR w.job NOT IN ('sets', 'cards', 'migrations')   -- not what only a person starts, nor the Italian names of the Magic sets: without them there are the English ones
    )
    SELECT 'jobs' AS part, NULL AS game, "lastGood" FROM stopped
    UNION ALL
    SELECT part, game, nullif(min(coalesce("lastGood", '-infinity')), '-infinity') FROM line
     WHERE CASE part WHEN 'restoreTest' THEN fails
                     WHEN 'backup' THEN coalesce("lastGood", '-infinity') < now() - interval '2 days'
                     WHEN 'prices' THEN coalesce("lastGood", '-infinity') < now() - interval '3 days'
                     ELSE fails AND since < now() - interval '3 days' END
       AND (part IN ('backup', 'restoreTest') OR NOT EXISTS (SELECT 1 FROM stopped))
     GROUP BY part, game
     ORDER BY game`.execute(db);
  if (!(await hasSpace())) rows.push({ part: "disk", game: null, lastGood: null });
  return rows.sort((a, b) => ServerPart.options.indexOf(a.part) - ServerPart.options.indexOf(b.part));
}

/** The part of the disk that is free, from 0 to 1. Of the folder of the photos: in the container `DATA_DIR` itself is on another disk. */
export async function freeSpace(): Promise<number> {
  const { bavail, blocks } = await statfs(`${process.env.DATA_DIR}/photos`);
  return bavail / blocks;
}
const hasSpace = () => freeSpace().then((free) => free >= 0.1, () => false);
