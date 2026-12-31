// How many copies are missing when the database refuses a movement: for the sentence that the person reads, never to decide (WU-45, steps 5, 8 and 9).
import "server-only";
import type { z } from "zod";
import type { undoRefused } from "@/contracts/changes.ts";
import { notEnough } from "../collections/not-enough.ts";
import { missing } from "../collections/taken-back.ts";
import { sql, type Reader } from "../db.ts";
import type { Subject } from "../subject.ts";

type Person = Pick<Subject, "userId">;

/** How many copies can leave on a day (null is today): not more than the free ones of now, nor than the ones owned on that day and on each later one. Null when the person has no such kind of copy. */
export async function availableOn(q: Reader, { userId }: Person, holdingId: string, day: string | null) {
  const { rows: [found] } = await sql<{ free: number; available: number; day: string }>`
    SELECT h.quantity - h.allocated AS free, d.day,
           greatest(0, least(h.quantity - h.allocated,
             (SELECT coalesce(sum(delta), 0) FROM portfolio.movement WHERE holding_id = h.holding_id AND occurred_on <= d.day),
             (SELECT min(copies)
                FROM (SELECT occurred_on, sum(sum(delta)) OVER (ORDER BY occurred_on) AS copies FROM portfolio.movement WHERE holding_id = h.holding_id GROUP BY occurred_on) days
               WHERE occurred_on > d.day)))::int AS available
      FROM portfolio.holding h, (SELECT coalesce(${day}::date, current_date) AS day) d WHERE h.holding_id = ${holdingId} AND h.user_id = ${userId}`.execute(q);
  return found ?? null;
}

/** A movement seen from its kind of copy: `copies` more from that day on, or fewer. */
export type Step = { holdingId: string; day: string; copies: number };

/** The opposite of a movement, for who takes it away. Null when the person has no such movement. */
export async function withoutMovement(q: Reader, { userId }: Person, movementId: string): Promise<Step | null> {
  const { rows: [step] } = await sql<Step>`
    SELECT h.holding_id::text AS "holdingId", m.occurred_on AS day, -m.delta AS copies
      FROM portfolio.movement m JOIN portfolio.holding h USING (holding_id) WHERE m.movement_id = ${movementId} AND h.user_id = ${userId}`.execute(q);
  return step ?? null;
}

/** With this step more: how many copies would be missing in the collections, how many on the worst day, and the first day below zero. */
export async function shortage(q: Reader, { holdingId, day, copies }: Step) {
  const { rows: [found] } = await sql<{ assigned: number; gone: number; firstDay: string | null }>`
    SELECT (h.allocated - h.quantity - ${copies}::int)::int AS assigned, days.gone, days."firstDay"
      FROM portfolio.holding h, (
           SELECT (-min(copies))::int AS gone, min(occurred_on) FILTER (WHERE copies < 0) AS "firstDay"
             FROM (SELECT occurred_on, sum(sum(delta)) OVER (ORDER BY occurred_on) AS copies
                     FROM (SELECT occurred_on, delta FROM portfolio.movement WHERE holding_id = ${holdingId} UNION ALL SELECT ${day}::date, ${copies}::int) all_steps GROUP BY occurred_on) each_day) days
     WHERE h.holding_id = ${holdingId}`.execute(q);
  return found!;
}

/** Why the undo cannot make this step, from the rule that the database refused. It reads in the transaction of the undo, just before that goes back. */
export async function whyNotBack(q: Reader, person: Person, rule: string, step: Step): Promise<z.input<typeof undoRefused>> {
  switch (rule) {
    case "movement_balance_ck":
      return { reason: "copiesGone", copies: (await shortage(q, step)).gone, collections: [] };
    case "holding_allocation_ck": {
      const { collections } = await notEnough(q, person, [step.holdingId]);
      return { reason: "copiesAssigned", copies: (await shortage(q, step)).assigned, collections: collections.map(({ collectionId, name }) => ({ collectionId, name })) };
    }
    case "movement_holding_id_fkey": // an import of the catalogue has joined two cards since, and with them their kinds of copy
    case "movement_import_batch_id_fkey": // the file of the movement was cancelled since
      return missing;
    default:
      throw new Error(`the undo of a movement does not expect ${rule}`);
  }
}
