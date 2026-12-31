// The part `value`: for each person the prices of the days to compute, from the saved files, and then the value of those days (WU-11, step 8).
import { sql } from "@/server/db.ts";
import type { Context } from "../context.ts";
import { source } from "../http.ts";
import { today } from "../prices/days.ts";
import { savedFiles, type Game } from "../prices/files.ts";
import { linkedGames } from "../prices/prices.ts";
import { downloadSingles, savedSingles } from "../prices/singles.ts";
import { record } from "../record.ts";
import { writeHistory, type Saved } from "./history.ts";

export function value(context: Context) {
  const { db, signal } = context;
  return record(context, { job: "value" }, async ({ stats }) => {
    const until = await today(db);
    // Without a list the days would have no price and count as computed, so nothing starts before every list is there.
    const singles = new Map<Game, Set<string>>();
    for (const game of await linkedGames(db)) singles.set(game, (await savedSingles(game)) ?? (await downloadSingles(source({ perSecond: 10, signal }), game)));
    const saved: Saved = { files: await savedFiles(), singles, leftOut: new Set<string>() };

    // The shortest first: who has a year to compute does not make the others wait.
    const { rows: people } = await sql<{ userId: string }>`
      SELECT user_id::text AS "userId" FROM portfolio.app_user WHERE least(value_running_from, value_due_from) <= ${until}::date
       ORDER BY least(value_running_from, value_due_from) DESC, user_id`.execute(db);
    Object.assign(stats, { people: people.length, prices: 0 });
    try {
      for (const { userId } of people) stats.prices = (stats.prices as number) + (await refresh(context, userId, until, saved));
    } finally {
      if (saved.leftOut.size > 0) stats.filesLeftOut = [...saved.leftOut].sort();
    }
  });
}

/**
 * The connection has no open transaction here, because the app waits for the row of this person: `refresh_value` closes one for each day.
 * Two refreshes of one person at the same time lose days for good, so the lock 7 stays until the end. Answers with how many prices are new.
 */
async function refresh(context: Context, userId: string, until: string, saved: Saved): Promise<number> {
  const { db } = context;
  let added = 0;
  await sql`SELECT pg_advisory_lock(7, ${userId}::integer)`.execute(db);
  try {
    for (let again = true; again; ) {
      const { rows: [start] } = await sql<{ day: string | null }>`SELECT portfolio.start_value_refresh(${userId}, ${until}::date)::text AS day`.execute(db);
      if (start!.day === null) break; // the account was removed for good meanwhile
      added += await writeHistory(context, userId, start!.day, until, saved);
      await sql`CALL portfolio.refresh_value(${userId}, ${until}::date)`.execute(db);
      const { rows: [left] } = await sql<{ again: boolean }>`SELECT value_due_from <= ${until}::date AS again FROM portfolio.app_user WHERE user_id = ${userId}`.execute(db);
      again = left?.again ?? false; // something has changed while the days were computed
    }
  } finally {
    await sql`SELECT pg_advisory_unlock(7, ${userId}::integer)`.execute(db);
  }
  return added;
}
