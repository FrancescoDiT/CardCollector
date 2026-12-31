// The days as the database writes them, "2026-12-25". Its today is the one of the movements too.
import { sql, type Reader } from "@/server/db.ts";

export async function today(db: Reader): Promise<string> {
  const { rows: [now] } = await sql<{ day: string }>`SELECT current_date::text AS day`.execute(db);
  return now!.day;
}

/** Some days after a day, or before it with a number below zero. */
export const daysFrom = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/** After sixty days a price is not shown any more, and the value does not use it. */
export const PRICE_DAYS = 60;
