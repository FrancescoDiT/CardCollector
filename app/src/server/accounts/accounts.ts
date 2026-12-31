import "server-only";
import * as contracts from "@/contracts/accounts.ts";
import { db, sql } from "../db.ts";
import { hasNothing } from "../exports/nothing.ts";
import { defineGuestReading, defineGuestWriting, defineReading, defineWriting, transaction } from "../operation.ts";
import { asGuest, hashPassword, isPassword, newPasswordProblem } from "./password.ts";
import { enter, openSession } from "./sessions.ts";
import { confirmPassword, countTry, forgetTries, isStill } from "./tries.ts";

// ---------- without a session ----------

async function isOpen(): Promise<boolean> {
  const { rows: [row] } = await sql<{ open: boolean }>`SELECT is_open AS open FROM auth.registration`.execute(db);
  return row?.open ?? false;
}

export const registration = defineGuestReading(contracts.registration, async () => ({ open: await isOpen() }));

export const register = defineGuestWriting(
  contracts.register,
  async ({ guest, refuse, keepSession }, { name, password }) => {
    if (!(await isOpen())) refuse("registrationClosed");
    const reason = newPasswordProblem(password, name);
    if (reason) refuse("passwordRefused", { reason });
    const hash = (await asGuest(() => hashPassword(password))) ?? refuse("busy"); // before the transaction, because the database takes one registration at a time and the others wait
    const token = await transaction(contracts.register.name, async (trx) => {
      const { user_id: userId } = await trx.insertInto("portfolio.app_user").values({ username: name }).returning("user_id").executeTakeFirstOrThrow();
      await trx.insertInto("auth.credential").values({ user_id: userId, password_hash: hash }).execute();
      return enter(trx, userId, guest);
    });
    keepSession(token);
    return {};
  },
  {
    app_user_username_key: ({ refuse }) => refuse("nameTaken"),
    registration_open_ck: ({ refuse }) => refuse("registrationClosed"), // meanwhile
  },
);

export const signIn = defineGuestWriting(contracts.signIn, async ({ guest, refuse, keepSession }, { name, password }) => {
  // What can be neither a name nor a password is an unknown name, and the database is not asked.
  const possible = contracts.UserName.safeParse(name).success && [...password.normalize("NFC")].length <= contracts.PASSWORD_LENGTH.max;
  const { tried, right } =
    (await asGuest(async () => {
      const tried = possible ? await countTry({ name }) : null;
      return { tried, right: await isPassword(password, tried?.hash ?? null) };
    })) ?? refuse("busy");
  if (!tried || !right) return refuse("wrongCredentials");
  const token = await transaction(contracts.signIn.name, async (trx) => {
    const { rows } = await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = ${tried.userId} AND deleted_at IS NULL FOR NO KEY UPDATE`.execute(trx);
    // Closed, or with another password, since it was checked.
    if (rows.length === 0 || !(await forgetTries(trx, tried.userId, tried.hash))) return refuse("wrongCredentials");
    return enter(trx, tried.userId, guest);
  });
  keepSession(token);
  return {};
});

/** There is no person to lock, because it works also when the session has already ended. */
export const signOut = defineGuestWriting(contracts.signOut, async ({ guest, keepSession }) => {
  await sql`DELETE FROM auth.session WHERE token_hash = decode(${guest.sessionId}, 'hex')`.execute(db);
  keepSession(null);
  return {};
});

// ---------- the account page ----------

export const profile = defineReading(contracts.profile, async ({ subject }) => {
  const { userId } = subject;
  const { rows: [row] } = await sql<{ at: Date; copies: number; collections: number }>`
    SELECT created_at AS at,
           (SELECT coalesce(sum(quantity), 0)::int FROM portfolio.holding WHERE user_id = ${userId}) AS copies,
           (SELECT count(*)::int FROM portfolio.collection WHERE user_id = ${userId}) AS collections
      FROM portfolio.app_user WHERE user_id = ${userId}`.execute(db);
  const { at, copies, collections } = row!;
  return { registeredAt: at.toISOString(), copies, collections, empty: await hasNothing(db, subject) };
});

export const sessions = defineReading(contracts.sessions, async ({ viewer: { userId, sessionId } }) => {
  const { rows } = await sql<{ sessionId: string; current: boolean; browser: string | null; system: string | null; from: Date; to: Date }>`
    SELECT encode(token_hash, 'hex') AS "sessionId", token_hash = decode(${sessionId}, 'hex') AS current, browser, system, created_at AS "from", expires_at AS "to"
      FROM auth.session WHERE user_id = ${userId} AND expires_at > now()
     ORDER BY current DESC, created_at DESC, token_hash`.execute(db);
  return { sessions: rows.map(({ from, to, ...session }) => ({ ...session, signedInAt: from.toISOString(), endsAt: to.toISOString() })) };
});

export const endSession = defineWriting(contracts.endSession, async ({ viewer: { userId }, trx, refuse }, { sessionId }) => {
  const { numAffectedRows } = await sql`DELETE FROM auth.session WHERE user_id = ${userId} AND token_hash = decode(${sessionId}, 'hex')`.execute(trx);
  if (!numAffectedRows) refuse("notFound");
  return { data: {} };
});

export const changeName = defineWriting<typeof contracts.changeName, never, string | null>(
  contracts.changeName,
  async ({ viewer, trx, ready: hash, refuse }, { name }) => {
    if (!(await isStill(trx, viewer, hash))) refuse("wrongPassword");
    await sql`UPDATE portfolio.app_user SET username = ${name} WHERE user_id = ${viewer.userId}`.execute(trx);
    return { data: {} };
  },
  {
    prepare: ({ viewer, refuse }, { password }) => confirmPassword(viewer, password, refuse),
    explain: { app_user_username_key: ({ refuse }) => refuse("nameTaken") },
  },
);

export const changePassword = defineWriting<typeof contracts.changePassword, never, { old: string | null; next: string }>(
  contracts.changePassword,
  async ({ viewer: { userId, sessionId }, trx, ready: { old, next }, refuse, keepSession }) => {
    const { numAffectedRows } = await sql`
      UPDATE auth.credential SET password_hash = ${next}, changed_at = now(), failed_attempts = 0, blocked_until = NULL
       WHERE user_id = ${userId} AND password_hash = ${old}`.execute(trx);
    if (!numAffectedRows) refuse("wrongPassword");
    // After the new hash. So a sign in with the old password at the same moment finds it, or leaves a session that goes away here.
    const { rows: ended } = await sql<{ this: boolean; browser: string | null; system: string | null }>`
      DELETE FROM auth.session WHERE user_id = ${userId} RETURNING token_hash = decode(${sessionId}, 'hex') AS this, browser, system`.execute(trx);
    keepSession(await openSession(trx, userId, ended.find((session) => session.this) ?? { browser: null, system: null }));
    return { data: {} };
  },
  {
    prepare: async ({ viewer, refuse }, { current, next }) => {
      const reason = newPasswordProblem(next, viewer.userName);
      if (reason) refuse("passwordRefused", { reason }); // it costs no try
      const old = await confirmPassword(viewer, current, refuse);
      if (next.normalize("NFC") === current.normalize("NFC")) refuse("passwordRefused", { reason: "same" }); // `current` is right by now
      return { old, next: await hashPassword(next) };
    },
  },
);

export const deleteAccount = defineWriting<typeof contracts.deleteAccount, never, string | null>(
  contracts.deleteAccount,
  async ({ viewer, trx, ready: hash, refuse, keepSession }) => {
    if (!(await isStill(trx, viewer, hash))) refuse("wrongPassword");
    await sql`DELETE FROM auth.session WHERE user_id = ${viewer.userId}`.execute(trx);
    await sql`UPDATE portfolio.app_user SET deleted_at = now(), calendar_token = NULL WHERE user_id = ${viewer.userId}`.execute(trx);
    keepSession(null);
    return { data: {} };
  },
  {
    prepare: ({ viewer, refuse }, { password }) => confirmPassword(viewer, password, refuse),
    explain: { admin_delete_ck: ({ refuse }) => refuse("administratorStays") },
  },
);

// ---------- the administrator ----------
// Each statement looks at the role again, and does not trust what the program knows of who is asking.

export const list = defineReading(contracts.list, async ({ viewer: { userId }, refuse }) => {
  const { rows } = await sql<{ userId: string; name: string; at: Date; administrator: boolean }>`
    SELECT u.user_id AS "userId", u.username AS name, u.created_at AS at, u.is_admin AS administrator
      FROM portfolio.app_user u
     WHERE u.deleted_at IS NULL AND EXISTS (SELECT 1 FROM portfolio.app_user a WHERE a.user_id = ${userId} AND a.is_admin)
     ORDER BY u.created_at DESC, u.user_id DESC`.execute(db);
  if (rows.length === 0) refuse("notFound");
  return { accounts: rows.map(({ at, ...account }) => ({ ...account, registeredAt: at.toISOString() })) };
});

/** The accounts that the administrator can close: open, and of somebody else. */
const canClose = (administrator: string, userId: string) => sql`
  user_id = ${userId} AND deleted_at IS NULL AND NOT is_admin AND EXISTS (SELECT 1 FROM portfolio.app_user a WHERE a.user_id = ${administrator} AND a.is_admin)`;

export const close = defineWriting<typeof contracts.close, never, string | null>(
  contracts.close,
  async ({ viewer, trx, ready: hash, refuse }, { userId }) => {
    if (!(await isStill(trx, viewer, hash))) refuse("wrongPassword");
    // First this one, which waits for a sign in of that person at the same moment. So the new session goes away too.
    const { numAffectedRows } = await sql`UPDATE portfolio.app_user SET deleted_at = now(), calendar_token = NULL WHERE ${canClose(viewer.userId, userId)}`.execute(trx);
    if (!numAffectedRows) refuse("notFound");
    await sql`DELETE FROM auth.session WHERE user_id = ${userId}`.execute(trx);
    return { data: {} };
  },
  {
    prepare: async ({ viewer, refuse }, { userId, password }) => {
      const { rows } = await sql`SELECT 1 FROM portfolio.app_user WHERE ${canClose(viewer.userId, userId)}`.execute(db);
      if (rows.length === 0) refuse("notFound"); // a wrong id costs no try
      return confirmPassword(viewer, password, refuse);
    },
  },
);

/** Who already has an account and the open sessions are not touched. */
export const setRegistration = defineWriting(contracts.setRegistration, async ({ viewer: { userId }, trx, refuse }, { open }) => {
  const { numAffectedRows } = await sql`
    UPDATE auth.registration SET is_open = ${open} WHERE EXISTS (SELECT 1 FROM portfolio.app_user WHERE user_id = ${userId} AND is_admin)`.execute(trx);
  if (!numAffectedRows) refuse("notFound");
  return { data: {} };
});
