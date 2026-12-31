// The copies offered by the app, and the ones that the documents ask for.
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";
import * as trades from "@/server/trades/trades.ts";
import { done } from "./help.ts";

type Input = Omit<Parameters<typeof trades.list>[1], "page">;

export async function everyPage(who: Viewer, input: Input = {}) {
  const read = async (page: number) => done(await trades.list(who, { ...input, page })).data;
  const first = await read(1);
  const rows = [...first.items];
  for (let page = 2; page <= first.pages; page++) rows.push(...(await read(page)).items);
  return rows;
}

/** The copies of each version in the list. */
export const copiesIn = (rows: Awaited<ReturnType<typeof everyPage>>) => Object.fromEntries(rows.map(({ version: { variantId }, offers }) => [variantId, offers.reduce((sum, { copies }) => sum + copies, 0)]));
export const offeredBy = async (who: Viewer) => copiesIn(await everyPage(who));

/** The query of docs/context/04-postgresql-schema.md, "Free copies beyond the number to keep". */
export async function expected({ userId }: Viewer, keep: number) {
  const { rows } = await sql<{ id: string; copies: number }>`
    SELECT h.variant_id::text AS id, least(sum(h.quantity) - ${keep}::int, sum(h.quantity - h.allocated))::int AS copies FROM portfolio.holding h
     WHERE h.user_id = ${userId} AND NOT EXISTS (SELECT 1 FROM portfolio.trade_exclusion x WHERE (x.user_id, x.variant_id) = (h.user_id, h.variant_id))
     GROUP BY h.variant_id HAVING sum(h.quantity) > ${keep}::int AND sum(h.quantity) > sum(h.allocated)`.execute(db);
  return Object.fromEntries(rows.map(({ id, copies }) => [id, copies]));
}

export const cents = (amount: string | null) => Math.round(Number(amount ?? 0) * 100);
