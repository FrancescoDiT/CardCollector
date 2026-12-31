import "server-only";
import type { z } from "zod";
import type { NoticeKey } from "@/contracts/notices.ts";
import { sql, type Trx } from "../db.ts";
import { markPricesRead } from "../wishes/reached.ts";

/** Marks some lines of the bell as read. A key without a saved notice, or of another person, finds no row. */
export async function markLinesRead(trx: Trx, userId: string, keys: readonly z.output<typeof NoticeKey>[]) {
  await markPricesRead(trx, userId, keys);
  const sets = keys.filter((key) => key.kind === "released" || key.kind === "announced");
  if (sets.length > 0) {
    await sql`
      UPDATE portfolio.set_notification n SET read_at = now() FROM unnest(${sets.map(({ setId }) => setId)}::bigint[], ${sets.map(({ kind }) => kind)}::text[]) AS k (set_id, kind)
       WHERE n.user_id = ${userId} AND n.set_id = k.set_id AND n.kind = k.kind AND n.read_at IS NULL`.execute(trx);
  }
  const accounts = keys.filter((key) => key.kind === "registered");
  if (accounts.length > 0) {
    // One moment for all of them: a new account marks the older ones too. Only the administrator writes it, whoever sends the key.
    await sql`
      UPDATE auth.registration r SET seen_until = n.at FROM (SELECT max(created_at) AS at FROM portfolio.app_user WHERE user_id = ANY (${accounts.map((key) => key.userId)}::bigint[])) n
       WHERE n.at > r.seen_until AND EXISTS (SELECT 1 FROM portfolio.app_user a WHERE a.user_id = ${userId} AND a.is_admin)`.execute(trx);
  }
}
