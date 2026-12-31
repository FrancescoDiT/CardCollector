// The part `alerts`: the price alerts and the limits of the wishes that the prices have reached (WU-11, step 9).
import { canStartAgain, sql, type Reader } from "@/server/db.ts";
import type { Context } from "../context.ts";
import { record } from "../record.ts";

export function alerts(context: Context) {
  const { db } = context;
  return record(context, { job: "alerts" }, async ({ stats }) => {
    // The newest day that is loaded, for each game: the file of one can arrive after the others. A day of prices has only the alerts that it reaches.
    const { rows: days } = await sql<{ day: string }>`
      SELECT DISTINCT max(source_version) AS day FROM ingest.sync_run WHERE job = 'prices' AND status = 'ok' GROUP BY stats ->> 'game' ORDER BY day`.execute(db);
    stats.reached = 0;
    for (const { day } of days) stats.reached = (stats.reached as number) + (await fire(db, day));
  });
}

/** It meets who is changing the same alerts, and PostgreSQL can stop it to let them go on. */
async function fire(db: Reader, day: string, tries = 5): Promise<number> {
  try {
    const { rows: [answer] } = await sql<{ reached: number }>`SELECT portfolio.fire_price_alerts(${day}::date) AS reached`.execute(db);
    return answer!.reached;
  } catch (error) {
    if (tries <= 1 || !canStartAgain(error)) throw error;
    return fire(db, day, tries - 1);
  }
}
