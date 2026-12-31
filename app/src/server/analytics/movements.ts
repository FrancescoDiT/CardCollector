// The movements of a period: the copies that came in for each column, and all of them by kind (WU-51, step 6). They are the same as in the headline, corrections included.
import "server-only";
import type { z } from "zod";
import type { added, kinds } from "@/contracts/analytics.ts";
import { Game, MovementKind } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import type { Subject } from "../subject.ts";
import type { GameCode } from "./owned.ts";
import { columnsOf, type Days } from "./period.ts";

/** FROM and WHERE of all the movements of a person, rows `m`, with the game of their card, a row `g`. */
const movementsOf = async ({ userId }: Subject, game: Scope) => sql`
  FROM portfolio.movement m JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
  JOIN catalog.game g USING (game_id)
 WHERE h.user_id = ${userId} AND ${await ofGame(game)}`;
const inPeriod = ({ base, to }: Days) => sql`m.occurred_on > ${base}::date AND m.occurred_on <= ${to}::date`;

/** `games` are the ones that the person has or had, also when nothing came in during the period. */
export async function addedIn(owner: Subject, game: Scope, days: Days): Promise<z.input<typeof added.output>> {
  const movements = await movementsOf(owner, game);
  type Arrival = { day: string; game: GameCode; copies: number };
  const { rows: [found] } = await sql<{ games: GameCode[]; arrivals: Arrival[] }>`
    SELECT (SELECT coalesce(jsonb_agg(DISTINCT g.code), '[]') ${movements}) AS games,
           (SELECT coalesce(jsonb_agg(x), '[]')
              FROM (SELECT m.occurred_on AS day, g.code AS game, sum(m.delta)::int AS copies ${movements} AND ${inPeriod(days)} AND m.delta > 0 GROUP BY 1, 2) x) AS arrivals`.execute(db);
  const { games, arrivals } = found!;
  const { unit, columns } = columnsOf(days);
  return {
    unit, games: Game.options.filter((code) => games.includes(code)),
    columns: columns.map(({ from, to }) => {
      const here = arrivals.filter(({ day }) => day >= from && day <= to);
      const copies = (code: GameCode) => here.filter((arrival) => arrival.game === code).reduce((sum, arrival) => sum + arrival.copies, 0);
      const [yugioh, pokemon, magic] = [copies("yugioh"), copies("pokemon"), copies("magic")];
      return { from, to, total: yugioh + pokemon + magic, yugioh, pokemon, magic };
    }),
  };
}

/** Only a purchase has an amount, and it is converted with the rate of its day. */
export async function kindsIn(owner: Subject, { currency }: Looks, game: Scope, days: Days): Promise<z.input<typeof kinds.output>> {
  const { rows } = await sql<{ kind: z.output<typeof MovementKind>; added: number; removed: number; paid: string | null; withoutAmount: number }>`
    SELECT x.kind, coalesce(sum(x.delta) FILTER (WHERE x.delta > 0), 0)::int AS added, coalesce(-sum(x.delta) FILTER (WHERE x.delta < 0), 0)::int AS removed,
           round(sum(x.delta * x.paid), 2)::text AS paid, coalesce(sum(x.delta) FILTER (WHERE x.delta > 0 AND x.paid IS NULL), 0)::int AS "withoutAmount"
      FROM (SELECT m.kind, m.delta, market.convert(m.unit_price, m.currency, ${currency}, m.occurred_on) AS paid
            ${await movementsOf(owner, game)} AND ${inPeriod(days)}) x GROUP BY x.kind`.execute(db);
  const purchases = rows.find(({ kind }) => kind === "purchase");
  return {
    kinds: MovementKind.options.flatMap((kind) => rows.filter((row) => row.kind === kind).map(({ added, removed }) => ({ kind, added, removed }))),
    paid: purchases?.paid ?? null, withoutAmount: purchases?.withoutAmount ?? 0,
  };
}
