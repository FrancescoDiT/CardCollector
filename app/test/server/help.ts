import { startingSettings } from "@/contracts/settings.ts";
import { sessionIdOf } from "@/server/accounts/sessions.ts";
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";

const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
/** With the settings of a new user. The token of the session is the user name, as in test/database/people.ts. */
export const viewer = (userId: string, administrator = false, userName = `user${userId}`): Viewer => ({
  userId, userName, administrator, sessionId: sessionIdOf(userName), language: "en", cardLanguage: "it", currency: "EUR", priceSourceId: null,
  settings: startingSettings, today, rateOn: null, pricesDay: today,
});
/** The three users of the test databases (test/database/people.ts): the administrator, another one, and one whose account was deleted. */
export const mario = viewer("1", true, "mario");
export const anna = viewer("2", false, "anna");
export const gone = viewer("3", false, "gone");

/** What the browser sends. */
export const call = <Input>(input: Input, changeId: string = crypto.randomUUID()) => ({ changeId, input });
export const refused = (code: string, details: object = {}) => ({ ok: false, error: { code, details } });
/** The data of an answer that has to be a yes. */
export function done<Data>(answer: { ok: true; data: Data; changeId: string | null } | { ok: false; error: { code: string } }) {
  if (!answer.ok) throw new Error(`refused with ${answer.error.code}`);
  return answer;
}

/** A new person who has nothing, only for one test. */
export async function newPerson(): Promise<Viewer> {
  const name = `t${crypto.randomUUID().slice(0, 12)}`;
  const { rows: [user] } = await sql<{ id: string }>`INSERT INTO portfolio.app_user (username) VALUES (${name}) RETURNING user_id::text AS id`.execute(db);
  return viewer(user!.id, false, name);
}
/** Gives a person some copies of a version, all the same, and answers with the id of the row of `holding`. */
export async function own({ userId }: Viewer, variantId: string, copies = 1, { lang = "it", condition = "NM", kind = "pack", daysAgo = 0 } = {}): Promise<string> {
  const { rows: [holding] } = await sql<{ id: string }>`
    INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) VALUES (${userId}, ${variantId}, ${lang}, ${condition})
    ON CONFLICT ON CONSTRAINT holding_version_key DO UPDATE SET lang_code = excluded.lang_code RETURNING holding_id::text AS id`.execute(db);
  await sql`INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) VALUES (${holding!.id}, ${copies}, ${kind}, current_date - ${daysAgo}::int)`.execute(db);
  return holding!.id;
}
/** A new person with two free copies of some different cards. */
export async function person(kinds: number): Promise<{ who: Viewer; holdings: string[] }> {
  const who = await newPerson();
  const { rows } = await sql<{ id: string }>`
    INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
    SELECT ${who.userId}, variant_id, 'en', 'NM' FROM catalog.printing_variant ORDER BY variant_id LIMIT ${kinds} RETURNING holding_id AS id`.execute(db);
  const holdings = rows.map(({ id }) => id);
  await sql`INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT unnest(${holdings}::bigint[]), 2, 'purchase'`.execute(db);
  return { who, holdings };
}
/** Closes the account of a person, as the administrator does. */
export async function close({ userId }: Viewer) {
  await sql`UPDATE portfolio.app_user SET deleted_at = now(), calendar_token = NULL WHERE user_id = ${userId}`.execute(db);
  await sql`DELETE FROM auth.session WHERE user_id = ${userId}`.execute(db);
}
/** Takes a person away with everything they have. Only a closed account can go (rule open_account_ck). */
export async function forget(who: Viewer) {
  await close(who);
  await sql`DELETE FROM portfolio.app_user WHERE user_id = ${who.userId}`.execute(db);
}
