// What a person owned on an evening, with the price of one copy. All the blocks start here, so their numbers are the same.
import "server-only";
import type { z } from "zod";
import type { Game, Total } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { priceOf, priceOn, total } from "../sql/price.ts";
import type { Subject } from "../subject.ts";
import type { Days } from "./period.ts";

export type GameCode = z.output<typeof Game>;

/** The evening of a past day, or null for now. */
export type When = string | null;
/** A period that ends today ends with the price of today, so its last number is the one of the card list. */
export const endOf = ({ to, today }: Pick<Days, "to" | "today">): When => (to === today ? null : to);
/** The day of the rate of exchange. */
export const rateDay = (when: When) => (when === null ? sql`current_date` : sql`${when}::date`);

/** The price of one copy in `eur`, for LEFT JOIN LATERAL. `row` is a row of the query around with the version, the language and the condition. */
export function priceAt(owner: Subject, when: When, row: string) {
  const kind = [sql.ref(`${row}.variant_id`), sql.ref(`${row}.lang_code`), sql.ref(`${row}.condition_code`)] as const;
  return when === null ? priceOf(owner, ...kind) : priceOn(owner, rateDay(when), ...kind);
}

/** A row for each kind of copy, for a FROM. `copies` is of that evening, and `allocated`, the ones in collections, is always of now. */
export async function ownedOn(owner: Subject, game: Scope, when: When) {
  const copies = when === null
    ? sql`h.quantity AS copies`
    : sql`sum(m.delta)::int AS copies FROM portfolio.movement m WHERE m.holding_id = h.holding_id AND m.occurred_on <= ${when}::date`;
  return sql`(
  SELECT h.holding_id, h.variant_id, h.lang_code, h.condition_code, h.allocated, p.printing_id, p.game_id, p.set_id, p.rarity_id, evening.copies, price.eur
    FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
    JOIN LATERAL (SELECT ${copies}) evening ON evening.copies > 0
    LEFT JOIN LATERAL ${priceAt(owner, when, "h")} price ON true
   WHERE h.user_id = ${owner.userId} AND ${await ofGame(game)})`;
}

/** `priced` is true when one of the copies has a price, also without a rate of exchange. */
export type Now = { copies: number; cards: number; free: number; value: z.input<typeof Total>; priced: boolean };
const NOTHING: Now = { copies: 0, cards: 0, free: 0, value: { value: "0.00", priced: 0, unpriced: 0 }, priced: false };

export type Binder = { all: Now; games: Record<GameCode, Now> };

/** The binder of now, together and for each game. */
export async function binderNow(owner: Subject, viewer: Looks, game: Scope): Promise<Binder> {
  const { rows } = await sql<Now & { game: GameCode | null }>`
    SELECT (SELECT code FROM catalog.game g WHERE g.game_id = o.game_id) AS game, coalesce(sum(o.copies), 0)::int AS copies, count(DISTINCT o.printing_id)::int AS cards,
           coalesce(sum(o.copies - o.allocated), 0)::int AS free, ${total(viewer, sql`o.copies`, sql`o.eur`)} AS value, coalesce(bool_or(o.eur IS NOT NULL), false) AS priced
      FROM ${await ownedOn(owner, game, null)} o GROUP BY GROUPING SETS ((o.game_id), ())`.execute(db);
  const of = (code: GameCode | null) => {
    const { game: _, ...now } = rows.find((row) => row.game === code) ?? { ...NOTHING, game: code };
    return now;
  };
  return { all: of(null), games: { yugioh: of("yugioh"), pokemon: of("pokemon"), magic: of("magic") } };
}

/** The copies of now of the games that are not in the question, so an empty page can show the way to them. */
export async function copiesOfOthers({ userId }: Pick<Subject, "userId">, game: Scope): Promise<number> {
  if (game === null) return 0;
  const { rows: [others] } = await sql<{ copies: number }>`
    SELECT coalesce(sum(h.quantity), 0)::int AS copies FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
     WHERE h.user_id = ${userId} AND NOT ${await ofGame(game)}`.execute(db);
  return others!.copies;
}
