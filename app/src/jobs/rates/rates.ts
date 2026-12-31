// The part `rates ecb`: how many dollars a euro was worth on each day, from the European Central Bank (WU-11, step 7).
import { z } from "zod";
import { sql } from "@/server/db.ts";
import type { Context } from "../context.ts";
import { source } from "../http.ts";
import { daysFrom, today } from "../prices/days.ts";
import { savedFiles } from "../prices/files.ts";
import { record } from "../record.ts";

const ADDRESS = "https://api.frankfurter.dev/v2/providers/ecb/rates";
/** The first one that the bank has. Before it the euro did not exist. */
const FIRST = "1999-01-04";
/** Saturdays, Sundays and holidays have no rate and are not in the answer. Such a day has the one before, so the question starts some days earlier. */
const EARLIER = -10;

const Rates = z.array(z.object({ date: z.iso.date(), base: z.literal("EUR"), quote: z.literal("USD"), rate: z.number().positive() }));

export function rates(context: Context) {
  const { db, signal } = context;
  return record(context, { job: "rates", source: "ecb" }, async (run) => {
    const now = await today(db);
    const { rows: [saved] } = await sql<{ first: string | null; last: string | null; movement: string | null }>`
      SELECT min(rate_on)::text AS first, max(rate_on)::text AS last, (SELECT min(occurred_on)::text FROM portfolio.movement) AS movement
        FROM market.exchange_rate WHERE base = 'EUR' AND quote = 'USD'`.execute(db);
    const { first, last, movement } = saved!;
    // The first day that needs one: of a price, or of a copy that was paid.
    const needed = [movement, (await savedFiles())[0]?.day, now].filter((day) => typeof day === "string").sort()[0]!;
    const periods = first === null || last === null ? [{ from: daysFrom(needed, EARLIER), to: now }] : [{ from: daysFrom(last, 1), to: now }];
    if (first !== null && needed < first) periods.push({ from: daysFrom(needed, EARLIER), to: daysFrom(first, -1) });

    const frankfurter = source({ perSecond: 10, signal });
    run.stats.days = 0;
    for (const { from, to } of periods.map((period) => ({ ...period, from: period.from < FIRST ? FIRST : period.from }))) {
      if (from > to) continue;
      const answer = Rates.parse(await frankfurter.json(`${ADDRESS}?quotes=USD&from=${from}&to=${to}`));
      // For days without a rate the answer is the last one before them, which can be there already.
      const { numAffectedRows } = await sql`
        INSERT INTO market.exchange_rate (rate_on, base, quote, rate)
        SELECT day, 'EUR', 'USD', rate FROM unnest(${answer.map(({ date }) => date)}::date[], ${answer.map(({ rate }) => rate)}::numeric[]) AS r (day, rate) ON CONFLICT DO NOTHING`.execute(db);
      run.stats.days = (run.stats.days as number) + Number(numAffectedRows);
      run.version = [run.version ?? "", ...answer.map(({ date }) => date)].sort().at(-1) || null;
    }
  });
}
