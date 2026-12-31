import "server-only";
import { db, type Trx } from "../db.ts";
import { gameIds } from "../sql/games.ts";

/**
 * All the queries of a page see the same moment. Without it, a card that another window takes out between two of them has no pocket any more, and the totals of the page
 * do not agree. A transaction has one connection, so its queries go one after the other.
 */
export async function atOneMoment<T>(read: (trx: Trx) => Promise<T>): Promise<T> {
  await gameIds(); // read once and kept. Inside, the first time, it would wait for a second connection while this one is taken
  return db.transaction().setIsolationLevel("repeatable read").setAccessMode("read only").execute(read);
}
