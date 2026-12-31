// The numbers and the short lists of the overview that need no price (WU-51, step 3).
import "server-only";
import { canCompare, type Days } from "../analytics/period.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql } from "../db.ts";
import type { Subject } from "../subject.ts";

type Person = Pick<Subject, "userId">;

/** The kinds of copy of a person, rows `h`, with their card `p`. */
const mine = async ({ userId }: Person, game: Scope) => sql`
  portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) WHERE h.user_id = ${userId} AND ${await ofGame(game)}`;

export async function copiesOf(person: Person, game: Scope) {
  const { rows: [found] } = await sql<{ copies: number; cards: number }>`
    SELECT coalesce(sum(h.quantity), 0)::int AS copies, count(DISTINCT p.printing_id)::int AS cards FROM ${await mine(person, game)} AND h.quantity > 0`.execute(db);
  return found!;
}

/** The copies that came in after the evening that the chart starts from. With one evening only, also the ones of that day: the first day of a binder would say zero. */
export async function addedAfter(person: Person, game: Scope, days: Days): Promise<number> {
  const { rows: [found] } = await sql<{ copies: number }>`
    SELECT coalesce(sum(m.delta), 0)::int AS copies FROM portfolio.movement m
     WHERE m.delta > 0 AND m.occurred_on ${canCompare(days) ? sql`>` : sql`>=`} ${days.base}::date
       AND m.holding_id IN (SELECT h.holding_id FROM ${await mine(person, game)})`.execute(db);
  return found!.copies;
}

/** The cards that were registered last and are still there, one kind of copy for each. It follows the moment of the registration, not the date given to the copies. */
export async function lastRegistered(person: Person, game: Scope, most: number): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`
    SELECT x.holding_id::text AS id
      FROM (SELECT DISTINCT ON (c.printing_id) c.holding_id, m.created_at, m.movement_id
              FROM (SELECT h.holding_id, p.printing_id FROM ${await mine(person, game)} AND h.quantity > 0) c JOIN portfolio.movement m USING (holding_id)
             WHERE m.delta > 0 ORDER BY c.printing_id, m.created_at DESC, m.movement_id DESC) x
     ORDER BY x.created_at DESC, x.movement_id DESC LIMIT ${most}`.execute(db);
  return rows.map(({ id }) => id);
}

/** The largest first. The cards without a rarity in the source are one group, without a name. */
export async function copiesByRarity(person: Person, game: Scope, most: number) {
  const { rows } = await sql<{ name: string | null; copies: number }>`
    SELECT r.name, sum(c.quantity)::int AS copies
      FROM (SELECT h.quantity, p.rarity_id FROM ${await mine(person, game)} AND h.quantity > 0) c LEFT JOIN catalog.rarity r ON r.rarity_id = c.rarity_id AND r.code <> 'unknown'
     GROUP BY r.rarity_id ORDER BY 2 DESC, r.sort_order DESC NULLS LAST, r.rarity_id LIMIT ${most}`.execute(db);
  return rows;
}
