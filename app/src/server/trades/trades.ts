import "server-only";
import * as contracts from "@/contracts/trades.ts";
import { missing } from "../collections/taken-back.ts";
import { sql, type Trx } from "../db.ts";
import { defineReading, defineWriting } from "../operation.ts";
import type { Viewer } from "../session.ts";
import { leftOutPage, offersPage, offersSummary } from "./offered.ts";
import { offersText } from "./text.ts";

// ---------- readings ----------

export const summary = defineReading(contracts.summary, ({ subject, viewer }, input) => offersSummary(subject, viewer, input));
export const list = defineReading(contracts.list, ({ subject, viewer }, { page, ...input }) => offersPage(subject, viewer, input, page));
export const leftOut = defineReading(contracts.leftOut, ({ subject, viewer }, { game, page }) => leftOutPage(subject, viewer, game, page));
export const text = defineReading(contracts.text, ({ subject, viewer }, input) => offersText(subject, viewer, input));

// ---------- the versions left out ----------

/** What both changes keep, so the undo of one can read the other. */
type Before = { variantId: string };

/** Writes whether a version is left out. It says whether it was not so already. */
async function write(trx: Trx, userId: string, variantId: string, out: boolean) {
  const { numAffectedRows } = await (out
    ? sql`INSERT INTO portfolio.trade_exclusion (user_id, variant_id) VALUES (${userId}, ${variantId}) ON CONFLICT DO NOTHING`
    : sql`DELETE FROM portfolio.trade_exclusion WHERE user_id = ${userId} AND variant_id = ${variantId}`).execute(trx);
  return Boolean(numAffectedRows);
}

/** The last change of this version that still counts says how it is. Without any it is as before the first one, which is the opposite of what that one did. */
async function backTo({ viewer: { userId }, trx, before: { variantId } }: { viewer: Viewer; trx: Trx; before: Before }) {
  const { rows: log } = await sql<{ out: boolean; counts: boolean }>`
    SELECT operation = ${contracts.leaveOut.name} AS out, undone_at IS NULL AS counts FROM portfolio.change
     WHERE user_id = ${userId} AND operation IN (${contracts.leaveOut.name}, ${contracts.putBack.name}) AND before ->> 'variantId' = ${variantId} ORDER BY made_at`.execute(trx);
  await write(trx, userId, variantId, log.findLast(({ counts }) => counts)?.out ?? !log[0]!.out);
}

export const leaveOut = defineWriting(
  contracts.leaveOut,
  async ({ viewer: { userId }, trx }, { variantId }) => ({ data: {}, before: (await write(trx, userId, variantId, true)) ? { variantId } : null }),
  {
    explain: { trade_exclusion_variant_id_fkey: ({ refuse }) => refuse("notFound") },
    undo: (context) => backTo(context),
    explainUndo: { trade_exclusion_variant_id_fkey: ({ refuse }) => refuse("undoRefused", missing) },
  },
);

export const putBack = defineWriting(
  contracts.putBack,
  async ({ viewer: { userId }, trx }, { variantId }) => ({ data: {}, before: (await write(trx, userId, variantId, false)) ? { variantId } : null }),
  { undo: (context) => backTo(context), explainUndo: { trade_exclusion_variant_id_fkey: ({ refuse }) => refuse("undoRefused", missing) } },
);
