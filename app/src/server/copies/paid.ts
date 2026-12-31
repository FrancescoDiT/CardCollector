// What the owned copies had cost. The card page, the export and the analytics use this one rule, so they never show two averages for the same copies.
import "server-only";
import type { RawBuilder } from "kysely";
import { sql } from "../db.ts";
import type { Looks } from "../session.ts";

/** Copies of one kind: the ones with a recorded price, what these had cost together, and the ones whose cost nobody wrote. */
export interface Paid { copies: number; cost: number; unknown: number }

/** One movement: how many copies came in, below zero when they left, and what was paid for each. Null without a price, which only a purchase can have. */
export type Step = readonly [delta: number, paid: number | null];

export const nothingPaid: Paid = { copies: 0, cost: 0, unknown: 0 };

/** The movements of a kind of copy, up to a day or all of them, each amount with the rate of its day. In a day the copies that came in go first, as in the rule `movement_balance_ck`. */
export const steps = (viewer: Looks, holding: RawBuilder<unknown>, until: RawBuilder<unknown> | null = null) => sql<Step[]>`(
  SELECT jsonb_agg(jsonb_build_array(step.delta, market.convert(step.unit_price, step.currency, ${viewer.currency}, step.occurred_on))
                   ORDER BY step.occurred_on, step.delta < 0, step.movement_id)
    FROM portfolio.movement step WHERE step.holding_id = ${holding} ${until === null ? sql`` : sql`AND step.occurred_on <= ${until}`})`;

/**
 * What stays after one more movement. Copies without a recorded price leave first, the others at their average until then,
 * so the average of the copies that stay changes only with a new purchase.
 */
export function paidAfter({ copies, cost, unknown }: Paid, [delta, paid]: Step): Paid {
  if (delta > 0) return paid === null ? { copies, cost, unknown: unknown + delta } : { copies: copies + delta, cost: cost + delta * paid, unknown };
  const free = Math.min(unknown, -delta);
  const others = -delta - free;
  return { copies: copies - others, cost: others === copies ? 0 : cost - (cost / copies) * others, unknown: unknown - free };
}

/** What one of the copies still owned had cost, on average. Null when no price is recorded for any of them. */
export function averagePaid(movements: Step[]): string | null {
  const { copies, cost } = movements.reduce(paidAfter, nothingPaid);
  return copies === 0 ? null : (cost / copies).toFixed(2);
}
