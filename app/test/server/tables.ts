// Everything that the database has about a person, to compare it before and after a change.
import { expect } from "vitest";
import { writePerson } from "../database/people.ts";
import { asOwner } from "./cards.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { viewer } from "./help.ts";

/** The tables that say whose they are through another one. A new table that is neither here nor has `user_id` stops the tests. */
const THROUGH: Record<string, string> = {
  movement: "holding", holding_photo: "holding", custom_set_card: "custom_set", collection_item: "collection", binder_pocket: "collection", import_draft_row: "import_draft",
};

type Row = Record<string, unknown>;
/** The rows of each table of `portfolio` and of `auth`: { place: [{ place_id: 1, … }], … }. */
export type Tables = Record<string, Row[]>;

const names = (async () => {
  const { rows } = await sql<{ schema: string; name: string; direct: boolean }>`
    SELECT n.nspname AS schema, c.relname AS name, EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = c.oid AND attname = 'user_id') AS direct
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind = 'r' AND n.nspname IN ('portfolio', 'auth') AND c.relname <> 'registration' ORDER BY 2`.execute(db);
  const unknown = rows.find(({ name, direct }) => !direct && !THROUGH[name]);
  if (unknown) throw new Error(`test/server/tables.ts does not know whose the rows of ${unknown.name} are`);
  return rows;
})();

export async function tablesOf({ userId }: Pick<Viewer, "userId">): Promise<Tables> {
  const parts = (await names).map(({ schema, name, direct }) => {
    const parent = THROUGH[name]!;
    const mine = direct ? sql`t.user_id = ${userId}` : sql`${sql.ref(`t.${parent}_id`)} IN (SELECT ${sql.ref(`${parent}_id`)} FROM ${sql.table(`portfolio.${parent}`)} WHERE user_id = ${userId})`;
    return sql`SELECT ${name}::text AS name, coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)), '[]') AS rows FROM ${sql.table(`${schema}.${name}`)} t WHERE ${mine}`;
  });
  const { rows } = await sql<{ name: string; rows: Row[] }>`${sql.join(parts, sql` UNION ALL `)}`.execute(db);
  return Object.fromEntries(rows.map(({ name, rows }) => [name, rows]));
}

/**
 * What an undo leaves on purpose (WU-41, acceptance criteria): the memory of the changes, new kinds of copy with zero copies, and the days whose value is computed again.
 * And in the draft of an import the id of the one that was undone, which is of nothing any more: with it the draft is open again (WU-52, step 8).
 */
function withoutTraces(after: Tables, before: Tables): Tables {
  const old = new Set(before.holding!.map(({ holding_id }) => holding_id));
  return {
    ...after,
    change: before.change!,
    app_user: after.app_user!.map((user, i) => ({ ...user, value_due_from: before.app_user![i]!.value_due_from })),
    import_draft: after.import_draft!.map((draft, i) => {
      const { import_batch_id, turn, updated_at } = before.import_draft![i] ?? {};
      const undone = draft.import_batch_id !== null && !after.import_batch!.some(({ import_batch_id: id }) => id === draft.import_batch_id);
      return undone ? { ...draft, import_batch_id, turn, updated_at } : draft;
    }),
    holding: after.holding!.filter(({ holding_id, quantity }) => quantity !== 0 || old.has(holding_id)),
  };
}
/** After an undo every table of the person is as before. */
export const expectBack = (after: Tables, before: Tables) => expect(withoutTraces(after, before)).toEqual(before);

/** A new person with something in every table, like mario and anna (test/database/people.ts), only for one test. */
export async function completePerson(): Promise<Viewer> {
  const name = `t${crypto.randomUUID().slice(0, 12)}`;
  return viewer(await asOwner((owner) => writePerson(owner, { name, more: 0, own: "AQ H01", word: "Blue" })), false, name);
}
