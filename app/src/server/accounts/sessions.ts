// The sessions. The browser has a random token, and the table only its hash, so a copy of the database opens nothing.
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { MAX_SESSIONS } from "@/contracts/accounts.ts";
import { sql, type Trx } from "../db.ts";
import type { Guest } from "../operation.ts";

/** The cookie lasts as long, but only the database says when a session ends. */
export const SESSION_DAYS = 30;

/** The hash of a token. It names the session everywhere, and nobody can go back from it to the token. */
export const sessionIdOf = (token: string) => createHash("sha256").update(token).digest("hex");

type Names = { browser: string | null; system: string | null };

/** In this order, because each browser also names others: Edge says that it is Chrome and Safari too. */
const BROWSERS: [string, RegExp][] = [
  ["Edge", /\bEdg(e|A|iOS)?\//], ["Opera", /\b(OPR|OPT|OPiOS|Opera)\b/], ["Samsung Internet", /\bSamsungBrowser\//], ["Firefox", /\b(Firefox|FxiOS)\//],
  ["Chrome", /(Chrome|Chromium|CriOS)\//], ["Safari", /\bSafari\//],
];
const SYSTEMS: [string, RegExp][] = [
  ["iPhone", /\biPhone\b/], ["iPad", /\biPad\b/], ["Android", /\bAndroid\b/], ["Windows", /\bWindows\b/], ["ChromeOS", /\bCrOS\b/], ["macOS", /\bMac(intosh| OS X)\b/], ["Linux", /\bLinux\b/],
];

/** What the browser says of itself in `User-Agent`, for the list of the sessions. The text itself is not saved, and what is not known stays empty. */
export function browserOf(userAgent: string | null): Names {
  const find = (list: [string, RegExp][]) => list.find(([, words]) => words.test(userAgent ?? ""))?.[0] ?? null;
  return { browser: find(BROWSERS), system: find(SYSTEMS) };
}

/** Opens a session after the lock on the person, and gives the token for the cookie. The ended ones go away, and the oldest ones when there are too many. */
export async function openSession(trx: Trx, userId: string, { browser, system }: Names): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await sql`
    DELETE FROM auth.session WHERE user_id = ${userId}
       AND (expires_at <= now() OR token_hash IN (
            SELECT token_hash FROM auth.session WHERE user_id = ${userId} AND expires_at > now() ORDER BY created_at DESC, token_hash OFFSET ${MAX_SESSIONS - 1}))`.execute(trx);
  await sql`
    INSERT INTO auth.session (token_hash, user_id, expires_at, browser, system)
    VALUES (decode(${sessionIdOf(token)}, 'hex'), ${userId}, now() + ${SESSION_DAYS} * interval '1 day', ${browser}, ${system})`.execute(trx);
  return token;
}

/** For who signs in or registers. The session that this browser had goes away: its cookie is lost, and nobody could end it any more. */
export async function enter(trx: Trx, userId: string, { sessionId, userAgent }: Guest): Promise<string> {
  await sql`DELETE FROM auth.session WHERE token_hash = decode(${sessionId}, 'hex')`.execute(trx);
  return openSession(trx, userId, browserOf(userAgent));
}
