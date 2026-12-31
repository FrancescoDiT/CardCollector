// What was paid for the copies still owned, against what they are worth (WU-51, step 8). When copies go away the rule is `paidAfter`, the one of the page of a card.
import "server-only";
import type { z } from "zod";
import type { spent } from "@/contracts/analytics.ts";
import { Game } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { nothingPaid, paidAfter, steps, type Step } from "../copies/paid.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import type { Subject } from "../subject.ts";
import { ratioOf, written } from "./cents.ts";
import { endOf, ownedOn, rateDay, type GameCode } from "./owned.ts";
import type { Days } from "./period.ts";
import { setsById } from "./sets.ts";

type Spent = z.input<typeof spent.output>;

/** In the currency of the person, not rounded yet. */
type Sum = { copies: number; paid: number; worth: number; notRecorded: number; noPrice: number; noPricePaid: number };
const NOTHING: Sum = { copies: 0, paid: 0, worth: 0, notRecorded: 0, noPrice: 0, noPricePaid: 0 };
const plus = (a: Sum, b: Sum): Sum => ({
  copies: a.copies + b.copies, paid: a.paid + b.paid, worth: a.worth + b.worth,
  notRecorded: a.notRecorded + b.notRecorded, noPrice: a.noPrice + b.noPrice, noPricePaid: a.noPricePaid + b.noPricePaid,
});

type Row = { setId: string; game: GameCode; /** Of one copy. */ price: number | null; steps: Step[] };

function sumOf({ price, steps }: Row): Sum {
  const { copies, cost, unknown } = steps.reduce(paidAfter, nothingPaid);
  if (price === null) return { ...NOTHING, notRecorded: unknown, noPrice: copies, noPricePaid: cost };
  return { ...NOTHING, copies, paid: cost, worth: copies * price, notRecorded: unknown };
}

const inCents = (value: number) => Math.round(value * 100);
/** Between the two written amounts. */
const difference = ({ paid, worth }: Sum) => inCents(worth) - inCents(paid);
const shown = (sum: Sum): Spent["all"] => ({
  copies: sum.copies, paid: written(inCents(sum.paid)), worth: written(inCents(sum.worth)),
  difference: written(difference(sum)), growth: ratioOf(difference(sum), inCents(sum.paid)),
  notRecorded: sum.notRecorded, noPrice: sum.noPrice, noPricePaid: written(inCents(sum.noPricePaid)),
});

const MOST_SETS = 200;

export async function spentOn(owner: Subject, viewer: Looks, game: Scope, days: Days): Promise<Spent> {
  const when = endOf(days);
  // The rate is asked once: `market.convert` for each row would double the time.
  const { rows } = await sql<Row>`
    SELECT o.set_id::text AS "setId", g.code AS game, (o.eur * rate.one)::float8 AS price, ${steps(viewer, sql`o.holding_id`, sql`${days.to}::date`)} AS steps
      FROM ${await ownedOn(owner, game, when)} o JOIN catalog.game g USING (game_id)
     CROSS JOIN (SELECT market.convert(1, 'EUR', ${viewer.currency}, ${rateDay(when)}) AS one OFFSET 0) rate`.execute(db);
  const [byGame, bySet] = [new Map<GameCode, Sum>(), new Map<string, Sum>()];
  let all = NOTHING;
  for (const row of rows) {
    const sum = sumOf(row);
    all = plus(all, sum);
    byGame.set(row.game, plus(byGame.get(row.game) ?? NOTHING, sum));
    bySet.set(row.setId, plus(bySet.get(row.setId) ?? NOTHING, sum));
  }
  const size = (sum: Sum) => Math.abs(difference(sum));
  const inOrder = [...bySet].sort(([oneId, one], [otherId, other]) => size(other) - size(one) || other.copies - one.copies || Number(oneId) - Number(otherId));
  const [first, others] = [inOrder.slice(0, MOST_SETS), inOrder.slice(MOST_SETS)];
  const sets = await setsById(viewer, first.map(([setId]) => setId));
  return {
    all: shown(all),
    games: Game.options.flatMap((code) => (byGame.has(code) ? [{ ...shown(byGame.get(code)!), game: code }] : [])),
    sets: first.map(([setId, sum]) => ({ ...shown(sum), set: sets.get(setId)! })),
    otherSets: others.length === 0 ? null : { ...shown(others.map(([, sum]) => sum).reduce(plus)), sets: others.length },
  };
}
