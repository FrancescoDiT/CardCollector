// The tries of a password, at the login and in the changes that ask for it. Each one is counted before the password is looked at, so many requests at
// the same moment cannot get around the limit: from the fifth in a row there is a wait, which doubles up to an hour, and after a hundred nobody can try.
import "server-only";
import type { mustWait, wrongPassword } from "@/contracts/accounts.ts";
import { db, sql, type Trx } from "../db.ts";
import { transaction, type Refuse } from "../operation.ts";
import type { Viewer } from "../session.ts";
import { isPassword } from "./password.ts";

const MOST = 100;
/** For the log, if something fails around the transaction. */
const NAME = "the tries of a password";

type Account = { name: string } | { userId: string };
/** Only an account that is open: a closed one is like a name that does not exist. */
const openAccount = (who: Account) => sql`
  (SELECT user_id FROM portfolio.app_user WHERE ${"name" in who ? sql`lower(username) = lower(${who.name})` : sql`user_id = ${who.userId}`} AND deleted_at IS NULL)`;

/** Counts a try and gives the hash to compare. Null when nobody has this account, or when it has to wait. It is saved at once, whatever comes after. */
export const countTry = (who: Account) =>
  transaction(NAME, async (trx) => {
    const { rows: [tried] } = await sql<{ userId: string; hash: string }>`
      UPDATE auth.credential
         SET failed_attempts = failed_attempts + 1,
             blocked_until = CASE WHEN failed_attempts >= 4
               THEN now() + least(interval '30 seconds' * 2 ^ least(failed_attempts - 4, 7), interval '1 hour') END
       WHERE user_id = ${openAccount(who)} AND failed_attempts < ${MOST}
         AND (blocked_until IS NULL OR blocked_until <= now())
      RETURNING user_id AS "userId", password_hash AS hash`.execute(trx);
    return tried ?? null;
  });

/** After a right password the count starts again. False when that password was replaced meanwhile. */
export async function forgetTries(trx: Trx, userId: string, hash: string): Promise<boolean> {
  const { numAffectedRows } = await sql`
    UPDATE auth.credential SET failed_attempts = 0, blocked_until = NULL WHERE user_id = ${userId} AND password_hash = ${hash}`.execute(trx);
  return numAffectedRows === 1n;
}

type AsksPassword = Refuse<{ wrongPassword: typeof wrongPassword; mustWait: typeof mustWait }>;

/**
 * The password of who is signed in, for a change that asks for it. Gives its hash, which `isStill` looks at again inside the transaction. It goes in `prepare`:
 * a hash takes time, and a change that is refused later would take back the count too, so five right passwords in a row could start a wait.
 */
export async function confirmPassword({ userId }: Viewer, password: string, refuse: AsksPassword): Promise<string | null> {
  const tried = await countTry({ userId });
  if (!tried) {
    const { rows: [now] } = await sql<{ tries: number; until: Date | null }>`
      SELECT failed_attempts AS tries, blocked_until AS until FROM auth.credential WHERE user_id = ${openAccount({ userId })}`.execute(db);
    if (!now) return null; // closed a moment ago: the lock on the person finds nobody, and says it
    return refuse("mustWait", { until: now.tries >= MOST ? null : (now.until ?? new Date()).toISOString() }); // without a moment somebody has just taken the block away
  }
  if (!(await isPassword(password, tried.hash))) return refuse("wrongPassword");
  await transaction(NAME, (trx) => forgetTries(trx, userId, tried.hash));
  return tried.hash;
}

/** Asked after the lock on the person, the answer stays right until the end: a new password takes the same lock. */
export async function isStill(trx: Trx, { userId }: Viewer, hash: string | null): Promise<boolean> {
  return (await sql`SELECT 1 FROM auth.credential WHERE user_id = ${userId} AND password_hash = ${hash}`.execute(trx)).rows.length > 0;
}
