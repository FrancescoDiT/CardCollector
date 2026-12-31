import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import type { z } from "zod";
import type { Settings } from "@/contracts/settings.ts";
import type { Currency, InterfaceLanguage } from "@/contracts/values.ts";
import { SESSION_DAYS, sessionIdOf } from "./accounts/sessions.ts";
import { cookieOf, openedAt } from "./address.ts";
import { db, sql } from "./db.ts";
import { savedSettings, type SavedSettings } from "./settings/saved.ts";

/** How the data are written for who looks. A function that reads the rows of a person takes only this of the viewer, so it cannot read the rows of the wrong one. */
export type Looks = {
  language: z.output<typeof InterfaceLanguage>;
  /** Of new cards, for the pictures of the cards still to get. */
  cardLanguage: Settings["defaultCardLang"];
  currency: z.output<typeof Currency>;
};

/** Who is asking, with everything that a page needs before its own data. One query reads it, and `settings.frame` gives it to the browser. */
export type Viewer = Looks & {
  userId: string;
  userName: string;
  administrator: boolean;
  priceSourceId: number | null;
  /** The hash of the token in the cookie. It names this browser in the list of the sessions, and opens nothing. */
  sessionId: string;
  /** Every other query takes them from here and never from the row, where an old value can still be. */
  settings: Settings;
  /** The day of the database, which knows the time zone. */
  today: string;
  /** The day of the rate that `market.convert` takes for an amount of today. Null with the euro, and without any rate. */
  rateOn: string | null;
  /** The day of the last prices, for the game that is most behind. */
  pricesDay: string | null;
};

/** The hash of the token that this browser sent, valid or not. The table of the sessions has only the hash. */
export async function sessionNow(): Promise<string | null> {
  const { name } = cookieOf(openedAt(await headers()));
  const token = (await cookies()).get(name)?.value;
  return token ? sessionIdOf(token) : null;
}

/** Only next.ts calls it, once everything is saved. Null takes the cookie away. */
export async function writeCookie(token: string | null) {
  const { name, secure } = cookieOf(openedAt(await headers()));
  (await cookies()).set(name, token ?? "", { secure, httpOnly: true, sameSite: "lax", path: "/", maxAge: token ? SESSION_DAYS * 86400 : 0 });
}

type Row = SavedSettings & Pick<Viewer, "userId" | "userName" | "administrator" | "priceSourceId" | "today" | "rateOn" | "pricesDay">;

/** Nobody for a session that has ended, for one that never was, and for an account that is closed. */
export async function viewerOf(sessionId: string): Promise<Viewer | null> {
  const { rows: [row] } = await sql<Row>`
    SELECT u.user_id AS "userId", u.username AS "userName", u.is_admin AS administrator, u.price_source_id AS "priceSourceId", u.ui_settings,
           u.ui_lang, u.default_card_lang, u.default_condition, u.currency, u.keep_copies,
           current_date AS today,
           CASE WHEN u.currency <> 'EUR' THEN
             (SELECT max(rate_on) FROM market.exchange_rate
               WHERE base = 'EUR' AND quote = u.currency AND rate_on <= current_date) END AS "rateOn",
           (SELECT min(day) FROM (SELECT max(r.source_version)::date AS day FROM ingest.sync_run r -- one row for each game and day (WU-11, step 2)
              WHERE r.job = 'prices' AND r.status = 'ok' AND r.started_at > now() - interval '60 days'
              GROUP BY r.stats ->> 'game') games) AS "pricesDay"
      FROM auth.session s JOIN portfolio.app_user u USING (user_id)
     WHERE s.token_hash = decode(${sessionId}, 'hex') AND s.expires_at > now() AND u.deleted_at IS NULL`.execute(db);
  if (!row) return null;
  const { userId, userName, administrator, priceSourceId, today, rateOn, pricesDay } = row;
  const settings = savedSettings(row);
  const looks: Looks = { language: settings.uiLang, cardLanguage: settings.defaultCardLang, currency: settings.currency };
  // A currency that the app does not know any more is the euro by now, which has no rate.
  return { ...looks, userId, userName, administrator, priceSourceId, sessionId, settings, today, rateOn: looks.currency === "EUR" ? null : rateOn, pricesDay };
}

/** Who is signed in. The layouts, the page and its blocks all ask, and it is read once for each request. */
export const viewerNow = cache(async (): Promise<Viewer | null> => {
  const sessionId = await sessionNow();
  return sessionId ? viewerOf(sessionId) : null;
});
