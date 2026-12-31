import "server-only";
import { db, sql } from "./db.ts";
import type { Viewer } from "./session.ts";

/** Not exported, so no other file can make one. The private field makes the compiler refuse an object with the same fields, also a copy with another id. */
class Checked {
  readonly userId: string;
  readonly priceSourceId: number | null;
  readonly #checked = true;
  constructor(userId: string, priceSourceId: number | null) {
    this.userId = userId;
    this.priceSourceId = priceSourceId;
  }
  static is = (value: object) => #checked in value;
}

/** Whose rows a query reads. It is not an id, so an id that arrives from the browser cannot take its place. */
export type Subject = Checked;

/** Who is signed in reads their own rows. `deletedAccount` is the only other way to make a subject. */
export const self = ({ userId, priceSourceId }: Viewer): Subject => new Checked(userId, priceSourceId);

/**
 * A deleted account, only for the administrator. Null for everybody else, for an open account and for an id that does not exist. The table says the role again, whatever
 * the program knows of the viewer. A lint rule lets only src/server/deleted-users import it.
 */
export async function deletedAccount({ userId: administrator }: Viewer, userId: string): Promise<Subject | null> {
  const { rows: [account] } = await sql<{ priceSourceId: number | null }>`
    SELECT price_source_id AS "priceSourceId" FROM portfolio.app_user
     WHERE user_id = ${userId} AND deleted_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM portfolio.app_user a WHERE a.user_id = ${administrator} AND a.is_admin)`.execute(db);
  return account ? new Checked(userId, account.priceSourceId) : null;
}
