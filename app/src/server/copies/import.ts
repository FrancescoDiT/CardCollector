// An imported file leaves with all its movements and comes back with the same numbers (WU-45, step 7). `cancelFile` is also the undo of its confirmation (WU-52).
import "server-only";
import type { z } from "zod";
import type { importInUse } from "@/contracts/copies.ts";
import { db, sql, type Trx } from "../db.ts";
import type { Looks } from "../session.ts";
import { cardName } from "../sql/name.ts";
import { codeFor } from "../sql/printing.ts";
import type { Subject } from "../subject.ts";

type Person = Pick<Subject, "userId">;
/** Rows made by `to_jsonb`. Only PostgreSQL reads them again, so their moments keep the microseconds. */
export type CancelledFile = { batch: object; rows: object[] };

/** Takes away the file with all its movements. Null when the person has no such file. */
export async function cancelFile(trx: Trx, { userId }: Person, importId: string): Promise<{ copies: number; kept: CancelledFile } | null> {
  const { rows: [file] } = await sql<{ batch: object }>`
    SELECT to_jsonb(b) AS batch FROM portfolio.import_batch b WHERE import_batch_id = ${importId} AND user_id = ${userId}`.execute(trx);
  if (!file) return null;
  const { rows: [gone] } = await sql<{ copies: number; rows: object[] }>`
    WITH gone AS (DELETE FROM portfolio.movement WHERE import_batch_id = ${importId} RETURNING *)
    SELECT coalesce(sum(delta), 0)::int AS copies, coalesce(jsonb_agg(to_jsonb(gone)), '[]') AS rows FROM gone`.execute(trx);
  await sql`DELETE FROM portfolio.import_batch WHERE import_batch_id = ${importId}`.execute(trx);
  return { copies: gone!.copies, kept: { ...file, rows: gone!.rows } };
}

/** All in one statement, or the days in between could go below zero. */
export async function bringFileBack(trx: Trx, { batch, rows }: CancelledFile) {
  await sql`INSERT INTO portfolio.import_batch OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_record(NULL::portfolio.import_batch, ${JSON.stringify(batch)}::jsonb)`.execute(trx);
  // A connection remembers how to read a table from when it was small, also for the trigger of the movements: without this, 20,000 rows can take a minute.
  await sql`ANALYZE portfolio.holding, portfolio.movement`.execute(trx);
  await sql`INSERT INTO portfolio.movement OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::portfolio.movement, ${JSON.stringify(rows)}::jsonb)`.execute(trx);
}

const MOST_CARDS = 20;

/** The details of `importInUse`: the kinds of copy that would have fewer copies than zero on some day, or than their collections have now. */
export async function whatStopsCancelling({ userId }: Person, viewer: Looks, importId: string): Promise<z.input<typeof importInUse>> {
  // Each kind of copy alone, with LATERAL: the days of all of them together take ten seconds for a large file
  const { rows: [answer] } = await sql<z.input<typeof importInUse>>`
    WITH file AS MATERIALIZED (SELECT holding_id, sum(delta) AS copies FROM portfolio.movement WHERE import_batch_id = ${importId} GROUP BY holding_id
    ), stopped AS MATERIALIZED (
      SELECT h.holding_id, h.variant_id, h.lang_code, h.condition_code, CASE WHEN days.gone > 0 THEN 'leftLater' ELSE 'assigned' END AS reason,
             CASE WHEN days.gone > 0 THEN days.gone ELSE h.allocated - h.quantity + file.copies END AS copies
        FROM file JOIN portfolio.holding h USING (holding_id) CROSS JOIN LATERAL (
             SELECT -min(copies) AS gone
               FROM (SELECT sum(sum(delta)) OVER (ORDER BY occurred_on) AS copies FROM portfolio.movement
                      WHERE holding_id = h.holding_id AND import_batch_id IS DISTINCT FROM ${importId} GROUP BY occurred_on) each_day) days
       WHERE h.user_id = ${userId} AND (days.gone > 0 OR h.allocated > h.quantity - file.copies)
    ), first AS (SELECT * FROM stopped ORDER BY copies DESC, holding_id LIMIT ${MOST_CARDS})
    SELECT (SELECT count(*)::int FROM stopped) AS total,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('printingId', p.printing_id::text, 'name', ${cardName(viewer, "c")},
                     'code', ${codeFor("p", "e", "g", [sql`f.lang_code`, sql`${viewer.language}`])}, 'lang', f.lang_code, 'condition', f.condition_code,
                     'reason', f.reason, 'copies', f.copies) ORDER BY f.copies DESC, f.holding_id), '[]')
              FROM first f JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) JOIN catalog.card c USING (card_id)
              JOIN catalog.card_set e ON e.set_id = p.set_id JOIN catalog.game g ON g.game_id = p.game_id) AS cards`.execute(db);
  return answer!;
}
