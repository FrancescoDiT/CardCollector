// The saved evenings of a person (WU-51, step 5): which days a question is about, and the value of each evening.
import "server-only";
import type { z } from "zod";
import type { Period } from "@/contracts/analytics.ts";
import { Game } from "@/contracts/values.ts";
import { daysFrom } from "@/jobs/prices/days.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { waitingDay } from "../copies/waiting.ts";
import { db, sql } from "../db.ts";
import type { Looks, Viewer } from "../session.ts";
import { inScope } from "../sets/rows.ts";
import type { Subject } from "../subject.ts";
import { eveningsOf, valueIn, type Moved, type Saved } from "./evenings.ts";
import type { Binder, GameCode } from "./owned.ts";
import { eveningsShown, periodOf, type Days } from "./period.ts";

type WaitingFrom = Awaited<ReturnType<typeof daysOf>>["waitingFrom"];

/** The days that a block shows, and the first one that the daily program still has to compute. */
export async function daysOf(owner: Subject, { today }: Pick<Viewer, "today">, asked: z.output<typeof Period>) {
  const { rows: [history] } = await sql<{ first: string | null; waitingFrom: string | null }>`
    SELECT (SELECT min(day) FROM portfolio.value_daily WHERE user_id = ${owner.userId}) AS first, ${waitingDay(owner)} AS "waitingFrom"`.execute(db);
  const { first, waitingFrom } = history!;
  return { days: periodOf(asked, today, first ?? today), waitingFrom };
}

/** Only when some days wait: which copies there were on an evening without a value. */
async function movedIn(owner: Subject, game: Scope, { to }: Days, waitingFrom: WaitingFrom): Promise<Moved[]> {
  if (waitingFrom === null || waitingFrom > to) return [];
  const { rows } = await sql<Moved>`
    SELECT g.code AS game, m.occurred_on AS day, sum(m.delta)::int AS delta
      FROM portfolio.movement m JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
      JOIN catalog.game g USING (game_id)
     WHERE h.user_id = ${owner.userId} AND m.occurred_on <= ${to}::date AND ${await ofGame(game)} GROUP BY 1, 2 ORDER BY 2`.execute(db);
  return rows;
}

async function savedFrom(owner: Subject, start: string, { to }: Days): Promise<Saved[]> {
  const { rows } = await sql<Saved>`
    SELECT g.code AS game, d.day, CASE WHEN d.priced_cards > 0 THEN (d.total_value * 100)::float8 END AS cents
      FROM portfolio.value_daily d JOIN catalog.game g USING (game_id) WHERE d.user_id = ${owner.userId} AND d.day BETWEEN ${start}::date AND ${to}::date`.execute(db);
  return rows;
}

/** One euro in the currency of who looks, on each of these days. Null without a rate. */
async function ratesOn({ currency }: Looks, days: string[]): Promise<Map<string, string | null>> {
  const { rows } = await sql<{ day: string; rate: string | null }>`
    SELECT day, round(market.convert(1, 'EUR', ${currency}, day), 8)::text AS rate FROM unnest(${days}::date[]) day`.execute(db);
  return new Map(rows.map(({ day, rate }) => [day, rate]));
}

export type Point = { day: string; total: string | null } & Record<GameCode, string | null>;
export type ByDay = {
  points: Point[];
  /** The games with copies on each evening. */
  owned: Map<string, GameCode[]>;
  /** The games of the copies in the period, with a price on some evening and without any. */
  games: GameCode[];
  gamesWithoutPrices: GameCode[];
};

/** The value of each evening from `base` to `to`. `now` is the binder of now, for a period that ends today: the daily program may not have passed yet. */
export async function valueByDay(owner: Subject, viewer: Looks, game: Scope, days: Days, waitingFrom: WaitingFrom, now: Promise<Binder> | null): Promise<ByDay> {
  const { first, base, to } = days;
  const shown = eveningsShown(days);
  // An evening that waits takes the one before, so the walk starts from the last evening that is right.
  const lastRight = waitingFrom === null ? base : daysFrom(waitingFrom, -1);
  const start = lastRight >= base ? base : lastRight < first ? first : lastRight;
  const [saved, moved, rates, live] = await Promise.all([savedFrom(owner, start, days), movedIn(owner, game, days, waitingFrom), ratesOn(viewer, shown), now]);

  const codes = game === null ? Game.options : [game];
  const evenings = eveningsOf({ start, to, games: codes, saved, moved, waitingFrom });
  const points = shown.map((day): Point => {
    if (live !== null && day === to) return pointOfNow(day, live, codes);
    const evening = evenings.get(day)!;
    const rate = rates.get(day) ?? null;
    const one = (code: GameCode) => (codes.includes(code) ? valueIn([evening[code]!], rate) : null);
    return { day, total: valueIn(codes.map((code) => evening[code]!), rate), yugioh: one("yugioh"), pokemon: one("pokemon"), magic: one("magic") };
  });

  const inPeriod = [...evenings].filter(([day]) => day >= base);
  const past = inPeriod.filter(([day]) => live === null || day !== to).map(([, evening]) => evening);
  const had = codes.filter((code) => past.some((evening) => evening[code]!.owned) || (live?.games[code].copies ?? 0) > 0);
  const games = had.filter((code) => past.some((evening) => evening[code]!.owned && evening[code]!.cents !== null) || live?.games[code].priced);
  return {
    points, games, gamesWithoutPrices: had.filter((code) => !games.includes(code)),
    owned: new Map(inPeriod.map(([day, evening]) => [day, codes.filter((code) => evening[code]!.owned)])),
  };
}

function pointOfNow(day: string, { all, games }: Binder, codes: readonly GameCode[]): Point {
  const amountOf = ({ value: { value, priced, unpriced } }: Binder["all"]) => (priced === 0 && unpriced > 0 ? null : value);
  const one = (code: GameCode) => (codes.includes(code) ? amountOf(games[code]) : null);
  return { day, total: amountOf(all), yugioh: one("yugioh"), pokemon: one("pokemon"), magic: one("magic") };
}

/**
 * The evenings whose prices are older, because the file of a game that the person had never arrived or cannot be read. A game without any file before has no mark, and today
 * neither: `pricesDay` says which prices are in use.
 */
export async function oldPricesOn({ to, today }: Days, owned: ByDay["owned"]): Promise<Set<string>> {
  const { rows } = await sql<{ game: GameCode; first: string; days: string[] }>`
    SELECT r.stats ->> 'game' AS game, min(r.source_version) AS first, array_agg(r.source_version) AS days
      FROM ingest.sync_run r WHERE r.job = 'prices' AND r.status = 'ok' AND r.source_version <= ${to} GROUP BY 1`.execute(db);
  const files = new Map(rows.map(({ game, first, days }) => [game, { first, days: new Set(days) }]));
  const isOld = (day: string, game: GameCode) => {
    const loaded = files.get(game);
    return loaded !== undefined && loaded.first < day && !loaded.days.has(day);
  };
  return new Set([...owned].flatMap(([day, games]) => (day !== today && games.some((game) => isOld(day, game)) ? [day] : [])));
}

/** Whether a card of the game has had a price on some saved evening. */
export async function hadPrices(owner: Subject, game: Scope): Promise<boolean> {
  const { rows } = await sql`
    SELECT 1 FROM portfolio.value_daily d JOIN catalog.game g USING (game_id)
     WHERE d.user_id = ${owner.userId} AND d.priced_cards > 0 AND ${inScope(game)} LIMIT 1`.execute(db);
  return rows.length > 0;
}
