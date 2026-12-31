// The part `notices`: what has come out and what the sources have just announced, for the bell of each person (WU-49, step 7).
import { sql } from "@/server/db.ts";
import { writeSetNotices } from "@/server/notices/write.ts";
import type { Context } from "../context.ts";
import { record } from "../record.ts";

export const notices = (context: Context) =>
  record(context, { job: "notices" }, async ({ stats }) => {
    // Its start and not its end, so what arrives while a run is working is of the next one. A run that failed moves nothing. As text, or its microseconds would be lost.
    const { rows: [last] } = await sql<{ since: string | null }>`
      SELECT max(started_at)::text AS since FROM ingest.sync_run WHERE job = 'notices' AND status IN ('ok', 'partial')`.execute(context.db);
    stats.written = await writeSetNotices(context.db, last!.since);
  });
