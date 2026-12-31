// Prices of invented days, the daily program for one person, and the readings of the analytics in few words.
import type { z } from "zod";
import type { Period } from "@/contracts/analytics.ts";
import type { Game } from "@/contracts/values.ts";
import * as analytics from "@/server/analytics/analytics.ts";
import type { Viewer } from "@/server/session.ts";
import { asOwner, type Version } from "./cards.ts";
import { done } from "./help.ts";

type Which = { source?: number; currency?: "EUR" | "USD"; lang?: string | null; condition?: string | null };

/** The prices of a version by days ago, in place of the ones it had. As in the real database, the one of today is only in `price_current`, together with the newest of the others. */
export async function prices({ variantId }: Pick<Version, "variantId">, byDaysAgo: Record<number, number>, which: Which = {}) {
  await asOwner(async (owner) => {
    await owner.query("DELETE FROM market.price_history WHERE variant_id = $1", [variantId]);
    await owner.query("DELETE FROM market.price_current WHERE variant_id = $1", [variantId]);
  });
  await morePrices({ variantId }, byDaysAgo, which);
}
export async function morePrices({ variantId }: Pick<Version, "variantId">, byDaysAgo: Record<number, number>, { source = 6, currency = "EUR", lang = null, condition = null }: Which = {}) {
  const rows = Object.entries(byDaysAgo).map(([daysAgo, price]) => ({ ago: Number(daysAgo), price })).sort((a, b) => a.ago - b.ago);
  const write = (table: string, some: typeof rows) => asOwner((owner) => owner.query(
    `INSERT INTO market.${table} (variant_id, source_id, captured_on, currency, lang_code, condition_code, metric, reference_price)
     SELECT $1, $2, current_date - ago, $3, $4, $5, 'trend', price FROM jsonb_to_recordset($6) r (ago int, price numeric)`, [variantId, source, currency, lang, condition, JSON.stringify(some)]));
  await write("price_history", rows.filter(({ ago }) => ago > 0));
  await write("price_current", rows.slice(0, 1));
}

/** The daily program passes for this person: the evenings up to yesterday have their value. */
export const saveEvenings = ({ userId }: Viewer) =>
  asOwner(async (owner) => {
    await owner.query("SET synchronous_commit = off");
    await owner.query("SELECT portfolio.start_value_refresh($1, current_date - 1)", [userId]);
    await owner.query("CALL portfolio.refresh_value($1, current_date - 1)", [userId]);
  });

/** The file of the prices of a game, some days ago, that was loaded or could not be read. */
export const loaded = (game: z.output<typeof Game>, daysAgo: number, status: "ok" | "failed" = "ok") =>
  asOwner((owner) => owner.query(
    `INSERT INTO ingest.sync_run (job, source_id, status, source_version, finished_at, stats)
     SELECT 'prices', source_id, $3, (current_date - $2::int)::text, now(), jsonb_build_object('game', $1::text) FROM ingest.source WHERE code = 'cardmarket'`, [game, daysAgo, status]));

type Question = { game?: z.input<typeof Game> | null; period?: z.input<typeof Period> };
const MONTH = { days: 30 } as const;
export const ask = (who: Viewer) => ({
  headline: async ({ game = null, period = MONTH }: Question = {}) => done(await analytics.headline(who, { game, period })).data,
  value: async ({ game = null, period = MONTH }: Question = {}) => done(await analytics.value(who, { game, period })).data,
  added: async ({ game = null, period = MONTH }: Question = {}) => done(await analytics.added(who, { game, period })).data,
  kinds: async ({ game = null, period = MONTH }: Question = {}) => done(await analytics.kinds(who, { game, period })).data,
  movers: async ({ game = null, period = MONTH }: Question = {}) => done(await analytics.movers(who, { game, period })).data,
  spent: async ({ game = null, period = MONTH }: Question = {}) => done(await analytics.spent(who, { game, period })).data,
  mix: async ({ game = null, period = MONTH }: Question = {}) => done(await analytics.mix(who, { game, period })).data,
  top: async ({ game = null, period = MONTH }: Question = {}) => done(await analytics.top(who, { game, period })).data,
});
