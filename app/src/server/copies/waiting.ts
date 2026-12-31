// The first day whose value the daily program still has to compute, for the sentence "the chart will follow" (WU-45, step 12). The charts say it too (WU-51).
import "server-only";
import type { z } from "zod";
import type { WaitingFrom } from "@/contracts/values.ts";
import { sql, type Reader } from "../db.ts";
import type { Subject } from "../subject.ts";

type Person = Pick<Subject, "userId">;

/** For a query that reads something else too. `value_due_from` is lowered by every change of the copies, `value_running_from` says where the program is at this moment. */
export const waitingDay = ({ userId }: Person) => sql<z.input<typeof WaitingFrom>>`(
  SELECT nullif(least(value_due_from, value_running_from, current_date), current_date) FROM portfolio.app_user WHERE user_id = ${userId})`;

/** Null when the charts are right. */
export async function waitingFrom(q: Reader, person: Person) {
  const { rows: [now] } = await sql<{ day: z.input<typeof WaitingFrom> }>`SELECT ${waitingDay(person)} AS day`.execute(q);
  return now!.day;
}
