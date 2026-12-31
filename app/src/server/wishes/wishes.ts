import "server-only";
import type { z } from "zod";
import * as contracts from "@/contracts/wishes.ts";
import { ofGame } from "../collections/limits.ts";
import { missing } from "../collections/taken-back.ts";
import { db, sql, type Trx } from "../db.ts";
import { defineReading, defineWriting } from "../operation.ts";
import { money, priceOf } from "../sql/price.ts";
import type { Subject } from "../subject.ts";
import { CARD_GONE, putBackWishes, removeAdded, type WishRow } from "./add-and-remove.ts";
import { alertForm as formOf, alertsPage } from "./alerts.ts";
import { changed, COLUMNS, detailsOf, EMPTY, mustTake, rowOf, type Details } from "./details.ts";
import { oneWish, wishesPage, wishTotals } from "./wished.ts";

// ---------- readings ----------

export const counts = defineReading(contracts.counts, async ({ subject: { userId } }, { game }) => {
  const here = await ofGame(game);
  const { rows: [found] } = await sql<z.input<typeof contracts.counts.output>>`
    SELECT (SELECT jsonb_build_object('here', count(*) FILTER (WHERE ${here}), 'everywhere', count(*))
              FROM portfolio.wishlist_item w JOIN catalog.printing p USING (printing_id) WHERE w.user_id = ${userId}) AS wishes,
           (SELECT jsonb_build_object('here', count(*) FILTER (WHERE ${here}), 'everywhere', count(*))
              FROM portfolio.price_alert a JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) WHERE a.user_id = ${userId}) AS alerts`.execute(db);
  return found!;
});

export const list = defineReading(contracts.list, ({ subject, viewer }, input) => wishesPage(subject, viewer, input));

export const totals = defineReading(contracts.totals, ({ subject, viewer }, { game }) => wishTotals(subject, viewer, game));

export const one = defineReading(contracts.one, async ({ subject, viewer, refuse }, { wishId }) => {
  const wish = await oneWish(subject, viewer, wishId);
  return wish ? { wish } : refuse("notFound");
});

export const alerts = defineReading(contracts.alerts, ({ subject, viewer }, { game, page }) => alertsPage(subject, viewer, game, page));

export const alertForm = defineReading(contracts.alertForm, async ({ subject, viewer, refuse }, { printingId }) => (await formOf(subject, viewer, printingId)) ?? refuse("notFound"));

// ---------- wishes ----------

export const add = defineWriting(
  contracts.add,
  async ({ viewer, trx, refuse }, { copies, ...sent }) => {
    const details: Details = { ...EMPTY, ...sent };
    if (details.collectionId) await mustTake(trx, viewer, details.collectionId, details.printingId, refuse);
    const { rows } = await sql<{ id: string }>`
      INSERT INTO portfolio.wishlist_item (user_id, ${COLUMNS}) SELECT ${viewer.userId}, n.* FROM ${rowOf(details)}, generate_series(1, ${copies}::int)
      RETURNING wishlist_item_id::text AS id`.execute(trx);
    if (rows.length === 0) refuse("notFound");
    const wishIds = rows.map(({ id }) => id);
    return { data: { wishIds }, before: { wished: wishIds } };
  },
  {
    explain: { wishlist_item_variant_id_printing_id_fkey: ({ refuse }) => refuse("notFound") }, // a version of another card, or one that does not exist
    undo: ({ viewer: { userId }, trx, before: { wished }, refuse }) => removeAdded(trx, userId, wished, refuse),
  },
);

export const change = defineWriting(
  contracts.change,
  async ({ viewer, trx, refuse }, { wishId, ...sent }) => {
    const now = await detailsOf(trx, viewer.userId, wishId);
    if (!now) return refuse("notFound");
    const next = await changed(trx, viewer, now, sent as Partial<Details>, refuse);
    // The row itself decides whether its notice still holds, so the nightly check can write it at the same moment. No row empties the three columns.
    const { numAffectedRows } = await sql`
      UPDATE portfolio.wishlist_item w
         SET (${COLUMNS}) = (SELECT n.*),
             (triggered_on, triggered_price, read_at) = (
               SELECT w.triggered_on, w.triggered_price, w.read_at
                WHERE (w.printing_id, w.variant_id, w.max_price, w.currency) IS NOT DISTINCT FROM (n.printing_id, n.variant_id, n.max_price, n.currency))
        FROM ${rowOf(next)}
       WHERE w.wishlist_item_id = ${wishId} AND w.user_id = ${viewer.userId}`.execute(trx);
    if (!numAffectedRows) refuse("notFound");
    return { data: {} };
  },
  { explain: { wishlist_item_variant_id_printing_id_fkey: ({ refuse }) => refuse("notFound") } },
);

export const oneMore = defineWriting(
  contracts.oneMore,
  async ({ viewer: { userId }, trx, refuse }, { wishId }) => {
    // The same moment and a higher id: it goes right after the ones added together with it. It has the notice too, or the same limit would be told again.
    const { rows: [more] } = await sql<{ wishId: string }>`
      INSERT INTO portfolio.wishlist_item (user_id, ${COLUMNS}, triggered_on, triggered_price, read_at, added_at)
      SELECT user_id, ${COLUMNS}, triggered_on, triggered_price, read_at, added_at FROM portfolio.wishlist_item WHERE wishlist_item_id = ${wishId} AND user_id = ${userId}
      RETURNING wishlist_item_id::text AS "wishId"`.execute(trx);
    return more ? { data: more, before: { wished: [more.wishId] } } : refuse("notFound");
  },
  { undo: ({ viewer: { userId }, trx, before: { wished }, refuse }) => removeAdded(trx, userId, wished, refuse) },
);

export const remove = defineWriting(
  contracts.remove,
  async ({ viewer: { userId }, trx, refuse }, { wishIds }) => {
    const { rows } = await sql<{ row: WishRow }>`
      DELETE FROM portfolio.wishlist_item WHERE user_id = ${userId} AND wishlist_item_id = ANY (${wishIds}::bigint[]) RETURNING to_jsonb(wishlist_item) AS row`.execute(trx);
    if (rows.length === 0) refuse("notFound");
    return { data: { removed: rows.length }, before: { rows: rows.map(({ row }) => row) } };
  },
  { undo: ({ viewer: { userId }, trx, before: { rows }, note }) => putBackWishes(trx, userId, rows, note), explainUndo: CARD_GONE },
);

// ---------- price alerts ----------

/** A version with whether it has a price today, and the oldest alert that the person has on it. `same` when that one still waits for exactly what is asked. */
async function versionToWatch(trx: Trx, owner: Subject, { variantId, direction, threshold }: z.output<typeof contracts.createAlert.input>) {
  const { rows: [version] } = await sql<{ priced: boolean; alertId: string | null; same: boolean | null }>`
    SELECT coalesce(pr.eur > 0, false) AS priced, a.price_alert_id::text AS "alertId",
           a.is_active AND (a.direction, a.threshold, a.currency) = (${direction}::text, ${threshold.amount}::numeric, ${threshold.currency}::char(3)) AS same
      FROM catalog.printing_variant v LEFT JOIN LATERAL ${priceOf(owner, sql`v.variant_id`)} pr ON true LEFT JOIN portfolio.price_alert a ON a.variant_id = v.variant_id AND a.user_id = ${owner.userId}
     WHERE v.variant_id = ${variantId} ORDER BY a.price_alert_id LIMIT 1`.execute(trx);
  return version ?? null;
}

export const createAlert = defineWriting(contracts.createAlert, async ({ subject, trx, refuse }, input) => {
  const version = await versionToWatch(trx, subject, input);
  if (!version) return refuse("notFound");
  const { alertId } = version;
  if (alertId) return version.same ? { data: { alertId } } : refuse("alertExists", { alertId }); // the same again: the first answer was lost
  if (!version.priced) refuse("noPrice");
  const { rows: [made] } = await sql<{ alertId: string }>`
    INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency)
    VALUES (${subject.userId}, ${input.variantId}, ${input.direction}, ${input.threshold.amount}, ${input.threshold.currency}) RETURNING price_alert_id::text AS "alertId"`.execute(trx);
  return { data: made! };
});

export const changeAlert = defineWriting(contracts.changeAlert, async ({ viewer: { userId }, trx, refuse }, { alertId, active, ...sent }) => {
  const { rows: [now] } = await sql<{ direction: string; threshold: z.output<typeof contracts.PriceLimit> }>`
    SELECT direction, ${money(sql`threshold`, sql`currency`)} AS threshold FROM portfolio.price_alert WHERE price_alert_id = ${alertId} AND user_id = ${userId}`.execute(trx);
  if (!now) return refuse("notFound");
  const { amount, currency } = sent.threshold ?? now.threshold;
  // The nightly check can switch the alert off at the same moment, so the row itself decides whether it is on and whether its notice still holds.
  await sql`
    UPDATE portfolio.price_alert a
       SET direction = n.direction, threshold = n.threshold, currency = n.currency,
           is_active = coalesce(n.active, a.is_active OR (a.direction, a.threshold, a.currency) IS DISTINCT FROM (n.direction, n.threshold, n.currency)),
           (triggered_on, triggered_price, read_at) = (
             SELECT a.triggered_on, a.triggered_price, a.read_at
              WHERE (a.direction, a.threshold, a.currency) IS NOT DISTINCT FROM (n.direction, n.threshold, n.currency) AND (a.is_active OR n.active IS NOT TRUE))
      FROM (VALUES (${sent.direction ?? now.direction}::text, ${amount}::numeric, ${currency}::char(3), ${active}::boolean)) AS n (direction, threshold, currency, active)
     WHERE a.price_alert_id = ${alertId} AND a.user_id = ${userId}`.execute(trx);
  return { data: {} };
});

type AlertRow = { variant_id: number } & Record<string, unknown>;

export const removeAlert = defineWriting(
  contracts.removeAlert,
  async ({ viewer: { userId }, trx, refuse }, { alertId }) => {
    const { rows: [gone] } = await sql<{ row: AlertRow }>`
      DELETE FROM portfolio.price_alert WHERE user_id = ${userId} AND price_alert_id = ${alertId} RETURNING to_jsonb(price_alert) AS row`.execute(trx);
    return gone ? { data: {}, before: gone } : refuse("notFound");
  },
  {
    undo: async ({ viewer: { userId }, trx, before: { row }, refuse }) => {
      // A version has one alert, in one direction or in the other.
      const { rows: other } = await sql`SELECT 1 FROM portfolio.price_alert WHERE user_id = ${userId} AND variant_id = ${row.variant_id}`.execute(trx);
      if (other.length > 0) refuse("undoRefused", { reason: "taken", copies: null, collections: [] });
      await sql`
        INSERT INTO portfolio.price_alert OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_record(NULL::portfolio.price_alert, ${JSON.stringify(row)}::jsonb)`.execute(trx);
    },
    explainUndo: { price_alert_variant_id_fkey: ({ refuse }) => refuse("undoRefused", missing) },
  },
);
