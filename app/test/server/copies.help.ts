// Copies that come in with the real operation, imported files and undos, for the tests of the copies and of the history.
import type { z } from "zod";
import type * as contracts from "@/contracts/copies.ts";
import { daysFrom } from "@/jobs/prices/days.ts";
import { undo } from "@/server/changes/changes.ts";
import * as copies from "@/server/copies/copies.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import { call, done, mario } from "./help.ts";

type Add = z.input<typeof contracts.add.input>;
/** One free Italian copy from a pack, today, for what is not said. */
export const input = (variantId: string, rest: Partial<Add> = {}): Add => ({ variantId, lang: "it", condition: "NM", quantity: 1, kind: "pack", ...rest });
export async function add(who: Viewer, variantId: string, rest?: Partial<Add>) {
  const { data, changeId } = done(await copies.add(who, call(input(variantId, rest))));
  return { ...data, changeId: changeId! };
}
export const takeBack = (who: Viewer, changeId: string | null) => undo(who, call({ changeId: changeId! }));
export const ago = (days: number) => daysFrom(mario.today, -days);

/** An imported file, a row for each kind of Italian copy: its version, the copies, how many days ago. Answers with its id and the rows of `holding`. */
export async function file({ userId }: Viewer, ...rows: [variantId: string, copies: number, daysAgo?: number][]) {
  const { rows: [batch] } = await sql<{ id: string }>`INSERT INTO portfolio.import_batch (user_id, file_name) VALUES (${userId}, 'cards.csv') RETURNING import_batch_id::text AS id`.execute(db);
  const { rows: holdings } = await sql<{ id: string }>`
    INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) SELECT ${userId}, v, 'it', 'NM' FROM unnest(${[...new Set(rows.map(([id]) => id))]}::bigint[]) v
    ON CONFLICT ON CONSTRAINT holding_version_key DO UPDATE SET lang_code = excluded.lang_code RETURNING holding_id::text AS id`.execute(db);
  await sql`
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, import_batch_id)
    SELECT h.holding_id, r.copies, 'purchase', current_date - r.ago, ${batch!.id} FROM jsonb_to_recordset(${JSON.stringify(rows.map(([v, copies, ago = 0]) => ({ v, copies, ago })))}::jsonb) r (v bigint, copies int, ago int)
      JOIN portfolio.holding h ON h.variant_id = r.v AND h.user_id = ${userId} AND h.lang_code = 'it' AND h.condition_code = 'NM'`.execute(db);
  return { importId: batch!.id, holdings: holdings.map(({ id }) => id) };
}

/** The movements of a person as PostgreSQL writes them, with their microseconds, from the first. */
export const movementRows = async ({ userId }: Viewer) =>
  (await sql<{ row: string }>`
    SELECT to_jsonb(m)::text AS row FROM portfolio.movement m JOIN portfolio.holding USING (holding_id) WHERE user_id = ${userId} ORDER BY movement_id`.execute(db)).rows.map(({ row }) => row);
/** How many copies there are, and how many of them in collections. */
export const counted = async (holdingId: string) =>
  (await sql<{ quantity: number; allocated: number }>`SELECT quantity, allocated FROM portfolio.holding WHERE holding_id = ${holdingId}`.execute(db)).rows[0]!;
