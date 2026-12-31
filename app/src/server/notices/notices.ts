import "server-only";
import type { z } from "zod";
import * as contracts from "@/contracts/notices.ts";
import { openedAt } from "../address.ts";
import { db, sql } from "../db.ts";
import { defineFile, defineGuestFile, defineReading, defineWriting } from "../operation.ts";
import { pricesReached, unreadPrices } from "../wishes/reached.ts";
import { newAccounts, setsInBell, unreadSets } from "./bell.ts";
import { calendarText } from "./calendar-text.ts";
import { markLinesRead } from "./mark-read.ts";
import { releaseCounts, releasesOf } from "./releases.ts";

// ---------- the bell ----------

export const list = defineReading(contracts.list, async ({ subject, viewer }, { game }) => {
  const [prices, sets, accounts] = await Promise.all([pricesReached(subject, viewer, game), setsInBell(subject, viewer, game), newAccounts(viewer)]);
  return { ...sets, alerts: prices.alerts, wishes: prices.wishes, registered: accounts.registered, unread: prices.unread + sets.unread + accounts.unread };
});

export const unread = defineReading(contracts.unread, async ({ subject, viewer }, { game }) => {
  const [prices, sets, accounts] = await Promise.all([unreadPrices(subject, viewer, game), unreadSets(subject, viewer, game), newAccounts(viewer)]);
  return { unread: prices + sets + accounts.unread };
});

export const markRead = defineWriting(contracts.markRead, async ({ viewer: { userId }, trx }, { keys }) => {
  await markLinesRead(trx, userId, keys);
  return { data: {} };
});

// ---------- the address of the calendar ----------

export const calendar = defineReading(contracts.calendar, async ({ viewer: { userId } }) => {
  const [{ rows: [person] }, games] = await Promise.all([
    sql<{ code: string | null }>`SELECT calendar_token AS code FROM portfolio.app_user WHERE user_id = ${userId}`.execute(db),
    releaseCounts(),
  ]);
  return { code: person!.code, games };
});

/** Two windows that make an address at the same time get the same one. */
export const createCalendar = defineWriting(contracts.createCalendar, async ({ viewer: { userId }, trx }) => {
  const { rows: [made] } = await sql<{ code: string }>`
    UPDATE portfolio.app_user SET calendar_token = coalesce(calendar_token, gen_random_uuid()) WHERE user_id = ${userId} RETURNING calendar_token AS code`.execute(trx);
  return { data: made! };
});

export const replaceCalendar = defineWriting(contracts.replaceCalendar, async ({ viewer: { userId }, trx }) => {
  const { rows: [made] } = await sql<{ code: string }>`UPDATE portfolio.app_user SET calendar_token = gen_random_uuid() WHERE user_id = ${userId} RETURNING calendar_token AS code`.execute(trx);
  return { data: made! };
});

export const removeCalendar = defineWriting(contracts.removeCalendar, async ({ viewer: { userId }, trx }) => {
  await sql`UPDATE portfolio.app_user SET calendar_token = NULL WHERE user_id = ${userId}`.execute(trx);
  return { data: {} };
});

// ---------- the calendar ----------

async function calendarFile(headers: Headers, { games, lang }: z.output<typeof contracts.downloadCalendar.input>) {
  const text = calendarText(await releasesOf(games, lang), lang, openedAt(headers)?.origin ?? null);
  // Never kept, or a cache would still answer for a code that was replaced.
  return new Response(text, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="cardcollector.ics"', "Cache-Control": "no-store" } });
}

export const downloadCalendar = defineFile(contracts.downloadCalendar, ({ headers }, input) => calendarFile(headers, input));

export const calendarFeed = defineGuestFile(contracts.calendarFeed, async ({ refuse, headers }, { code, ...content }) => {
  // PostgreSQL would answer a badly written code with an error, and the caller would know that it was not only wrong.
  const written = contracts.CalendarCode.safeParse(code);
  if (!written.success) return refuse("notFound");
  const { rows } = await sql`SELECT 1 FROM portfolio.app_user WHERE calendar_token = ${written.data} AND deleted_at IS NULL`.execute(db);
  return rows.length > 0 ? calendarFile(headers, content) : refuse("notFound");
});
