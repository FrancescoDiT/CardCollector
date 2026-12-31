// The deleted accounts themselves: the list, and the top of the page of one (WU-53, steps 4 and 5).
import "server-only";
import type { z } from "zod";
import { Filters } from "@/contracts/cards.ts";
import type * as contracts from "@/contracts/deleted-users.ts";
import { rowsOf, summaryOf, type Summary } from "../cards/owned-cards.ts";
import { db, sql } from "../db.ts";
import type { Looks, Viewer } from "../session.ts";
import { amount } from "../sql/price.ts";
import type { Subject } from "../subject.ts";

type Users = z.input<typeof contracts.list.output>["users"];
type User = z.input<typeof contracts.user.output>;

/**
 * The last one first. The value is the one of the last night, so no price is looked for: the daily program covers these accounts too. Without a night yet, or without a rate
 * of exchange, every copy is one without a price. Null when the table says that the viewer is not the administrator.
 */
export async function deletedUsers(viewer: Viewer): Promise<Users | null> {
  type Row = Omit<Users[number], "deletedAt"> & { at: Date };
  const { rows } = await sql<Row | { userId: null }>`
    SELECT u.user_id::text AS "userId", u.username AS name, u.deleted_at AS at, c.copies, jsonb_build_object(
             'value', coalesce(l.value, '0.00'), 'priced', CASE WHEN l.value IS NULL THEN 0 ELSE l.priced END, 'unpriced', CASE WHEN l.value IS NULL THEN c.copies ELSE l.unpriced END) AS value
      FROM portfolio.app_user me
      LEFT JOIN portfolio.app_user u ON u.deleted_at IS NOT NULL
      LEFT JOIN LATERAL (SELECT coalesce(sum(h.quantity), 0)::int AS copies FROM portfolio.holding h WHERE h.user_id = u.user_id) c ON true
      LEFT JOIN LATERAL (
        SELECT ${amount(viewer, sql`sum(total_value)`)} AS value, sum(priced_cards) AS priced, sum(cards - priced_cards) AS unpriced
          FROM portfolio.value_daily WHERE user_id = u.user_id AND day = (SELECT max(day) FROM portfolio.value_daily WHERE user_id = u.user_id)) l ON c.copies > 0
     WHERE me.user_id = ${viewer.userId} AND me.is_admin
     ORDER BY u.deleted_at DESC, u.user_id DESC`.execute(db);
  if (rows.length === 0) return null;
  return rows.flatMap((row) => {
    if (row.userId === null) return [];
    const { at, ...user } = row;
    return [{ ...user, deletedAt: at.toISOString() }];
  });
}

/** With the prices of today, added up like above the cards of an open account. Null for an account that was given back a moment ago. */
export async function headOf(owner: Subject, viewer: Looks): Promise<User | null> {
  type Row = Pick<User, "userId" | "name" | "collections"> & { registered: Date; deleted: Date; summary: Summary };
  const everyCard = await rowsOf(owner, viewer, { filters: Filters.parse({}), game: null, sort: "value", direction: null });
  const { rows: [found] } = await sql<Row>`
    SELECT u.user_id::text AS "userId", u.username AS name, u.created_at AS registered, u.deleted_at AS deleted, owned.summary,
           (SELECT count(*)::int FROM portfolio.collection k WHERE k.user_id = u.user_id) AS collections
      FROM portfolio.app_user u, (SELECT ${summaryOf(viewer)} AS summary FROM (${everyCard}) c) owned
     WHERE u.user_id = ${owner.userId} AND u.deleted_at IS NOT NULL`.execute(db);
  if (!found) return null;
  const { registered, deleted, summary: { copies, cards, value }, ...user } = found;
  return { ...user, registeredAt: registered.toISOString(), deletedAt: deleted.toISOString(), copies, cards, value };
}

/** For the name of a file. Null for an account that was given back a moment ago. */
export async function nameOf({ userId }: Subject): Promise<string | null> {
  const { rows: [user] } = await sql<{ name: string }>`SELECT username AS name FROM portfolio.app_user WHERE user_id = ${userId} AND deleted_at IS NOT NULL`.execute(db);
  return user?.name ?? null;
}
