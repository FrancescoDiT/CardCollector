// The draft of a person in the database: each one has one, and nothing of it counts as owned (WU-52, steps 1, 4 and 7).
import "server-only";
import type { z } from "zod";
import type { ArrivalKind, Currency } from "@/contracts/values.ts";
import { sql, type Reader, type Trx } from "../db.ts";
import type { Subject } from "../subject.ts";
import type { Fields } from "./columns.ts";
import type { Choices, DraftRow, Reading } from "./read.ts";

type Person = Pick<Subject, "userId">;

/** How the draft reads its text. The last three are used where the file says nothing. */
export type Kept = Reading & {
  fileName: string | null;
  content: string;
  monthFirst: boolean | null;
  day: string;
  kind: z.output<typeof ArrivalKind>;
  currency: z.output<typeof Currency>;
};
export type Draft = Kept & {
  draftId: string;
  turn: number;
  /** Its import, as long as it exists: the draft is closed. An import that is undone or cancelled opens it again, and one that comes back closes it. */
  importId: string | null;
};

/** The draft of the person, or null when it is not there any more. Without an id, the one that there is. */
export async function draftOf(q: Reader, { userId }: Person, draftId: string | null = null): Promise<Draft | null> {
  const { rows: [draft] } = await sql<Draft>`
    SELECT import_draft_id::text AS "draftId", turn, file_name AS "fileName", content, separator, has_header AS header, fields, month_first AS "monthFirst",
           default_day AS day, default_kind AS kind, default_currency AS currency,
           (SELECT b.import_batch_id::text FROM portfolio.import_batch b WHERE b.import_batch_id = d.import_batch_id) AS "importId"
      FROM portfolio.import_draft d WHERE user_id = ${userId} AND (${draftId}::bigint IS NULL OR import_draft_id = ${draftId})`.execute(q);
  return draft ?? null;
}

/** Whether the draft is still as somebody read it. Ask it after the lock. */
export async function isAsBefore(trx: Trx, { userId }: Person, { draftId, turn, importId }: Pick<Draft, "draftId" | "turn" | "importId">): Promise<boolean> {
  const { rows } = await sql`
    SELECT 1 FROM portfolio.import_draft d WHERE user_id = ${userId} AND import_draft_id = ${draftId} AND turn = ${turn}
       AND (SELECT b.import_batch_id FROM portfolio.import_batch b WHERE b.import_batch_id = d.import_batch_id) IS NOT DISTINCT FROM ${importId}::bigint`.execute(trx);
  return rows.length > 0;
}

/** The cards chosen by hand, by the line of their row. */
export async function choicesOf(q: Reader, draftId: string): Promise<Choices> {
  const { rows } = await sql<{ line: number; card: string }>`
    SELECT line, printing_id::text AS card FROM portfolio.import_draft_row WHERE import_draft_id = ${draftId} AND doubt IS NOT NULL AND printing_id IS NOT NULL`.execute(q);
  return new Map(rows.map(({ line, card }) => [line, card]));
}

/** Every change of a draft, or of one of its rows, ends here: it gets another turn, and it is of no import. */
export const TOUCHED = { turn: sql<number>`turn + 1`, updated_at: sql<Date>`clock_timestamp()`, import_batch_id: null };

const columnsFor = ({ fileName, content, separator, header, fields, monthFirst, day, kind, currency }: Kept) => ({
  file_name: fileName, content, separator, has_header: header, fields: sql<string[]>`${fields satisfies Fields}::text[]`, month_first: monthFirst, default_day: day, default_kind: kind, default_currency: currency,
});

/** A new draft takes the place of the one that was there. */
export async function newDraft(trx: Trx, { userId }: Person, kept: Kept, rows: DraftRow[]): Promise<string> {
  await trx.deleteFrom("portfolio.import_draft").where("user_id", "=", userId).execute();
  const { id } = await trx.insertInto("portfolio.import_draft").values({ user_id: userId, ...columnsFor(kept) }).returning("import_draft_id as id").executeTakeFirstOrThrow();
  await saveRows(trx, id, rows);
  return id;
}

/** The same draft, read again. */
export async function changeDraft(trx: Trx, draftId: string, kept: Kept, rows: DraftRow[]) {
  await trx.updateTable("portfolio.import_draft").set({ ...columnsFor(kept), ...TOUCHED }).where("import_draft_id", "=", draftId).execute();
  await sql`DELETE FROM portfolio.import_draft_row WHERE import_draft_id = ${draftId}`.execute(trx);
  await saveRows(trx, draftId, rows);
}

const PART = 5_000;
async function saveRows(trx: Trx, draftId: string, rows: DraftRow[]) {
  for (let from = 0; from < rows.length; from += PART) {
    await sql`
      INSERT INTO portfolio.import_draft_row (import_draft_id, line, state, raw, problems, doubt, found_by, candidates, fitting, printing_id, variant_id, lang_code, condition_code,
             quantity, unit_price, currency, occurred_on, kind)
      SELECT ${draftId}, r.* FROM jsonb_to_recordset(${JSON.stringify(rows.slice(from, from + PART))}::jsonb) r (line integer, state text, raw jsonb, problems jsonb, doubt text, found_by text,
             candidates bigint[], fitting integer, printing_id bigint, variant_id bigint, lang_code text, condition_code text, quantity integer, unit_price numeric, currency text, occurred_on date, kind text)`.execute(trx);
  }
}
