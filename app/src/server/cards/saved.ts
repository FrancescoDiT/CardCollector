// The saved filters of a person, each with the number of its cards (WU-44, step 8).
import "server-only";
import type { z } from "zod";
import { filtersFrom } from "@/contracts/cards.ts";
import type * as contracts from "@/contracts/cards.ts";
import { inScope, type Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import { viewerNow, type Looks } from "../session.ts";
import type { Subject } from "../subject.ts";
import { owned, parts, passing } from "./passing.ts";
import { stillThere } from "./still-there.ts";

/** Only their names, quick enough to be in the first piece of the page. They keep the place of the filters, or the cards below would move when these arrive. */
export async function savedNames(): Promise<string[]> {
  const viewer = await viewerNow();
  if (!viewer) return []; // the blocks of the page go to the login
  const { rows } = await sql<{ name: string }>`SELECT name FROM portfolio.saved_filter WHERE user_id = ${viewer.userId} ORDER BY created_at, saved_filter_id`.execute(db);
  return rows.map(({ name }) => name);
}

/** In the order they were made. The cards of the person are read once for all the filters. */
export async function savedFilters(subject: Subject, viewer: Looks, game: Scope): Promise<z.input<typeof contracts.savedFilters.output>> {
  const { rows: saved } = await sql<{ savedFilterId: string; name: string; criteria: unknown }>`
    SELECT saved_filter_id AS "savedFilterId", name, criteria FROM portfolio.saved_filter WHERE user_id = ${subject.userId} ORDER BY created_at, saved_filter_id`.execute(db);
  const { left, names } = await stillThere(subject, viewer, saved.map(({ criteria }) => filtersFrom(criteria)));
  if (saved.length === 0) return { savedFilters: [], names };

  const { inGame } = await inScope(game);
  const numbers = left.map(({ filters }) => {
    const { from, where } = passing(subject, { filters, inGame: sql`true` }, { rows: sql`mine s`, kept: sql`part` });
    return sql`(SELECT count(DISTINCT s.printing_id)::int FROM ${from} WHERE ${where})`;
  });
  const { rows: [counted] } = await sql<{ cards: number[] }>`
    WITH mine AS MATERIALIZED (SELECT s.* FROM ${owned(subject)} WHERE ${inGame}), part AS MATERIALIZED (SELECT part.* FROM ${parts(subject)})
    SELECT ARRAY[${sql.join(numbers)}] AS cards`.execute(db);
  return { savedFilters: saved.map(({ savedFilterId, name }, i) => ({ savedFilterId, name, ...left[i]!, cards: counted!.cards[i]! })), names };
}
