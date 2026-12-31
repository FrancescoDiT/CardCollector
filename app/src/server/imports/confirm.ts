// The yes: the ready rows of a draft become one import, all or none (WU-52, steps 8 and 9).
import "server-only";
import type { z } from "zod";
import type { undoRefused } from "@/contracts/changes.ts";
import { notEnough } from "../collections/not-enough.ts";
import { missing } from "../collections/taken-back.ts";
import { cancelFile } from "../copies/import.ts";
import { attempt, sql, type Reader, type Trx } from "../db.ts";
import type { Subject } from "../subject.ts";
import type { Draft } from "./saved.ts";

type Person = Pick<Subject, "userId">;

/**
 * The ready rows whose version is not in the catalogue any more, or whose card the source has withdrawn. Nothing stops the import of a catalogue while a draft
 * waits, and it can join two cards: then the copies have to go to the one that stays. By line, with the version that the person has seen.
 */
export async function doubtfulRows(q: Reader, draftId: string): Promise<ReadonlyMap<number, string>> {
  const { rows } = await sql<{ line: number; variantId: string }>`
    SELECT r.line, r.variant_id::text AS "variantId"
      FROM portfolio.import_draft_row r LEFT JOIN catalog.printing_variant v USING (variant_id) LEFT JOIN catalog.printing p ON p.printing_id = v.printing_id
     WHERE r.import_draft_id = ${draftId} AND r.state = 'ready' AND (p.printing_id IS NULL OR p.retired_on IS NOT NULL)`.execute(q);
  return new Map(rows.map(({ line, variantId }) => [line, variantId]));
}

/** A connection remembers how to read a table from when it was small, also for the trigger of the movements. Without this 20,000 rows can take a minute. */
export const measureCopies = (q: Reader) => sql`ANALYZE portfolio.holding, portfolio.movement`.execute(q);

/** Null without a ready row. */
export async function bringIn(trx: Trx, { userId }: Person, { draftId, fileName }: Draft): Promise<{ importId: string; rows: number; copies: number } | null> {
  const { rows: [batch] } = await sql<{ importId: string; rows: number; copies: number }>`
    WITH ready AS (SELECT count(*)::int AS rows, sum(quantity)::int AS copies FROM portfolio.import_draft_row WHERE import_draft_id = ${draftId} AND state = 'ready'
    ), batch AS (INSERT INTO portfolio.import_batch (user_id, file_name) SELECT ${userId}, ${fileName} FROM ready WHERE rows > 0 RETURNING import_batch_id)
    SELECT import_batch_id::text AS "importId", rows, copies FROM batch, ready`.execute(trx);
  if (!batch) return null;
  await sql`
    INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
    SELECT DISTINCT ${userId}::bigint, r.variant_id, r.lang_code, r.condition_code
      FROM portfolio.import_draft_row r WHERE r.import_draft_id = ${draftId} AND r.state = 'ready'
    ON CONFLICT ON CONSTRAINT holding_version_key DO NOTHING`.execute(trx);
  await measureCopies(trx);
  await sql`
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency, import_batch_id)
    SELECT h.holding_id, r.quantity, r.kind, r.occurred_on, r.unit_price, r.currency, ${batch.importId}
      FROM portfolio.import_draft_row r
      JOIN portfolio.holding h ON h.user_id = ${userId} AND h.variant_id = r.variant_id AND h.lang_code = r.lang_code AND h.condition_code = r.condition_code AND h.grading_company IS NULL
     WHERE r.import_draft_id = ${draftId} AND r.state = 'ready' ORDER BY r.line`.execute(trx);
  await sql`UPDATE portfolio.import_draft SET import_batch_id = ${batch.importId}, turn = turn + 1, updated_at = clock_timestamp() WHERE import_draft_id = ${draftId}`.execute(trx);
  return batch;
}

/** Why a file cannot go away, with all its kinds of copy together. */
async function whyNot(q: Reader, person: Person, importId: string, rule: string): Promise<z.input<typeof undoRefused>> {
  const { rows: [found] } = await sql<{ gone: number; assigned: number; holdings: string[] | null }>`
    WITH file AS MATERIALIZED (SELECT holding_id, sum(delta) AS copies FROM portfolio.movement WHERE import_batch_id = ${importId} GROUP BY holding_id)
    SELECT sum(greatest(days.gone, 0))::int AS gone, sum(greatest(h.allocated - h.quantity + file.copies, 0))::int AS assigned,
           array_agg(h.holding_id::text) FILTER (WHERE h.allocated > h.quantity - file.copies) AS holdings
      FROM file JOIN portfolio.holding h USING (holding_id) CROSS JOIN LATERAL (
           SELECT -min(copies) AS gone
             FROM (SELECT sum(sum(delta)) OVER (ORDER BY occurred_on) AS copies FROM portfolio.movement
                    WHERE holding_id = h.holding_id AND import_batch_id IS DISTINCT FROM ${importId} GROUP BY occurred_on) each_day) days`.execute(q);
  const { gone, assigned, holdings } = found!;
  if (rule === "movement_balance_ck") return { reason: "copiesGone", copies: gone, collections: [] };
  const { collections } = await notEnough(q, person, holdings ?? []);
  return { reason: "copiesAssigned", copies: assigned, collections: collections.map(({ collectionId, name }) => ({ collectionId, name })) };
}

/** Takes the whole import back, or says why it cannot. The kinds of copy that it made stay, with zero copies: a later change can still name one. */
export async function takeOut(trx: Trx, person: Person, importId: string): Promise<z.input<typeof undoRefused> | null> {
  let isThere = false;
  const rule = await attempt(trx, async () => void (isThere = (await cancelFile(trx, person, importId)) !== null));
  if (rule === "movement_balance_ck" || rule === "holding_allocation_ck") return whyNot(trx, person, importId, rule);
  if (rule) throw new Error(`the undo of an import does not expect ${rule}`);
  return isThere ? null : missing;
}
