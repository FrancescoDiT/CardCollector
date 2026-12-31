// The reminder of a release (WU-49, step 6). The daily job reads it for the notice, and so does the bell.
import "server-only";
import { remind } from "@/contracts/sets.ts";
import { sql, type Reader, type Trx } from "../db.ts";
import type { Subject } from "../subject.ts";

/** What a change has written. A change that found the reminder as it wanted it is not kept, so each row of the log is a real one. */
export type Reminder = { setId: string; on: boolean };
type Person = Pick<Subject, "userId">;

/** Answers whether something has changed. */
export async function writeReminder(trx: Trx, { userId }: Person, { setId, on }: Reminder): Promise<boolean> {
  const { numAffectedRows } = await (on
    ? sql`INSERT INTO portfolio.set_reminder (user_id, set_id) VALUES (${userId}, ${setId}) ON CONFLICT DO NOTHING`
    : sql`DELETE FROM portfolio.set_reminder WHERE user_id = ${userId} AND set_id = ${setId}`).execute(trx);
  return Boolean(numAffectedRows);
}

/** What the changes that still count say of a set: the last one that is not undone, otherwise the opposite of the first one. Two changes can be taken back in any order. */
export async function wantedReminder(q: Reader, { userId }: Person, setId: string): Promise<Reminder> {
  const { rows: [wanted] } = await sql<{ on: boolean }>`
    WITH log AS (SELECT made_at, undone_at, (before ->> 'on')::boolean AS "on" FROM portfolio.change WHERE user_id = ${userId} AND operation = ${remind.name} AND before ->> 'setId' = ${setId})
    SELECT coalesce((SELECT "on" FROM log WHERE undone_at IS NULL ORDER BY made_at DESC LIMIT 1), (SELECT NOT "on" FROM log ORDER BY made_at LIMIT 1)) AS "on"`.execute(q);
  return { setId, on: wanted!.on };
}
