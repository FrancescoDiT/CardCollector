// What only who runs the server can do for an account, in the container of the app: its role can write the passwords. The answers are typed on the
// terminal and are never in the command, or they would stay in its history.
import { PASSWORD_LENGTH } from "@/contracts/accounts.ts";
import { hashPassword, newPasswordProblem } from "@/server/accounts/password.ts";
import { db, sql } from "@/server/db.ts";
import { transaction } from "@/server/operation.ts";
import type { Command } from "../command.ts";
import { asking, type Ask } from "./questions.ts";

const WHY: Record<NonNullable<ReturnType<typeof newPasswordProblem>>, string> = {
  tooShort: `It needs ${PASSWORD_LENGTH.min} characters or more.`,
  tooLong: `It can have ${PASSWORD_LENGTH.max} characters at most.`,
  onlyNames: "It is made only of the user name or of the name of the app.",
  common: "Too many people use it.",
};

function nothing(reason: string) {
  console.error(`${reason} Nothing has changed.`);
  return 1;
}

/** Only an open account. The one that is deleted goes back first, from the panel of the administrator. */
async function accountAskedFor(ask: Ask) {
  const name = (await ask("User name: "))?.trim() ?? "";
  const { rows: [account] } = await sql<{ userId: string; name: string }>`
    SELECT user_id AS "userId", username AS name FROM portfolio.app_user WHERE lower(username) = lower(${name}) AND deleted_at IS NULL`.execute(db);
  return account ?? null;
}

/** For who has forgotten the password. Every browser is signed out. */
export const password: Command = (_, stop) =>
  asking(stop, async (ask) => {
    const account = await accountAskedFor(ask);
    if (!account) return nothing("No open account has this name.");
    const next = (await ask("New password, which is not shown: ", true)) ?? "";
    const problem = newPasswordProblem(next, account.name);
    if (problem) return nothing(WHY[problem]);
    if ((await ask("The same once more: ", true)) !== next) return nothing("The two are not the same.");
    const hash = await hashPassword(next);
    const saved = await transaction("password", async (trx) => {
      const { rows } = await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = ${account.userId} AND deleted_at IS NULL FOR NO KEY UPDATE`.execute(trx);
      if (rows.length === 0) return false;
      await sql`UPDATE auth.credential SET password_hash = ${hash}, changed_at = now(), failed_attempts = 0, blocked_until = NULL WHERE user_id = ${account.userId}`.execute(trx);
      await sql`DELETE FROM auth.session WHERE user_id = ${account.userId}`.execute(trx);
      return true;
    });
    if (!saved) return nothing("The account was closed meanwhile.");
    console.log(`${account.name} signs in with the new password. Every browser is signed out.`);
    return 0;
  });

/** For who remembers the password and has to wait, also when somebody else has typed the wrong ones. The password and the open sessions stay. */
export const unblock: Command = (_, stop) =>
  asking(stop, async (ask) => {
    const account = await accountAskedFor(ask);
    if (!account) return nothing("No open account has this name.");
    const { numAffectedRows } = await sql`
      UPDATE auth.credential SET failed_attempts = 0, blocked_until = NULL WHERE user_id = ${account.userId} AND failed_attempts > 0`.execute(db);
    if (!numAffectedRows) return nothing(`${account.name} does not have to wait.`);
    console.log(`${account.name} can sign in again with the same password.`);
    return 0;
  });
