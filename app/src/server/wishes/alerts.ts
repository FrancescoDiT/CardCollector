// The price alerts of a person with the price of today (WU-50, step 7).
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import type * as contracts from "@/contracts/wishes.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, money, priceOf, typedAmount } from "../sql/price.ts";
import { printingBrief, toGet } from "../sql/printing.ts";
import { pricedVersions, versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type Sql = RawBuilder<unknown>;
type Alert = z.input<typeof contracts.Alert>;
type Form = z.input<typeof contracts.alertForm.output>;

/**
 * The part `watched` of a query: the alerts `a` for some cards `p`. `now` is the price of today in the currency of the alert, rounded as on the screen, because the person
 * compares the two amounts that they read.
 */
const watched = (owner: Subject, cards: Sql) => sql`watched AS MATERIALIZED (
  SELECT x.*, CASE WHEN x.triggered_on IS NOT NULL THEN 'reached' WHEN NOT x.is_active THEN 'off' WHEN x.now IS NULL THEN 'noPrice' ELSE 'waiting' END AS state,
         abs(x.now - x.threshold) / CASE WHEN x.past THEN x.threshold ELSE x.now END AS gap
    FROM (SELECT a.*, v.printing_id, pr.eur, n.now, coalesce(CASE a.direction WHEN 'above' THEN n.now >= a.threshold ELSE n.now <= a.threshold END, false) AS past
            FROM portfolio.price_alert a JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
            LEFT JOIN LATERAL ${priceOf(owner, sql`a.variant_id`)} pr ON true
           CROSS JOIN LATERAL (SELECT nullif(round(market.convert(pr.eur, 'EUR', a.currency, current_date), 2), 0) AS now) n
           WHERE a.user_id = ${owner.userId} AND ${cards}) x)`;

const threshold = (viewer: Looks) => typedAmount(viewer, sql`a.threshold`, sql`a.currency`);

/** A page of the alerts: the reached ones, then the closest to their threshold, then those without a price and the ones switched off. */
export async function alertsPage(owner: Subject, viewer: Looks, game: Scope, page: number) {
  const { rows } = await sql<Alert & { total: number }>`
    WITH ${watched(owner, await ofGame(game))},
    page AS (SELECT a.*, row_number() OVER (ORDER BY array_position('{reached,waiting,noPrice,off}'::text[], a.state), a.triggered_on DESC,
                                                     CASE WHEN a.past THEN 0 ELSE a.gap END NULLS LAST, a.price_alert_id) AS at
               FROM watched a ORDER BY at LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE})
    SELECT t.total, a.price_alert_id::text AS "alertId", ${printingBrief(viewer, "p", toGet())} AS printing, ${versionBrief("v")} AS version, a.direction, ${threshold(viewer)} AS threshold, a.state,
           CASE WHEN a.triggered_on IS NOT NULL THEN jsonb_build_object('on', a.triggered_on, 'price', ${money(sql`a.triggered_price`, sql`a.currency`)}) END AS reached,
           ${amount(viewer, sql`a.eur`)} AS price, a.past, a.gap::float8 AS gap
      FROM (SELECT count(*)::int AS total FROM watched) t LEFT JOIN page a ON true
      LEFT JOIN catalog.printing_variant v ON v.variant_id = a.variant_id LEFT JOIN catalog.printing p ON p.printing_id = a.printing_id ORDER BY a.at`.execute(db);
  const { total } = rows[0]!;
  const items = rows.flatMap(({ total: _, ...alert }): Alert[] => (alert.alertId === null ? [] : [alert]));
  return { items, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total };
}

/** The oldest one of each version. An import that joins two cards can leave two on the same version, and every screen shows the same one. */
const oneForEach = sql`SELECT DISTINCT ON (a.variant_id) a.* FROM watched a ORDER BY a.variant_id, a.price_alert_id`;

/** What the window of an alert shows. Null for a card that does not exist, or that has no version. */
export async function alertForm(owner: Subject, viewer: Looks, printingId: string): Promise<Form | null> {
  type Row = Pick<Form, "printing"> & { versions: Omit<Form["versions"][number], "alert">[] | null; alerts: Record<string, Form["versions"][number]["alert"]> };
  const { rows: [form] } = await sql<Row>`
    WITH ${watched(owner, sql`p.printing_id = ${printingId}`)}
    SELECT ${printingBrief(viewer, "p", toGet())} AS printing, ${pricedVersions(owner, viewer, "p")} AS versions,
           (SELECT coalesce(jsonb_object_agg(a.variant_id, jsonb_build_object('alertId', a.price_alert_id::text, 'direction', a.direction, 'threshold', ${threshold(viewer)}, 'state', a.state)), '{}')
              FROM (${oneForEach}) a) AS alerts
      FROM catalog.printing p WHERE p.printing_id = ${printingId}`.execute(db);
  if (!form?.versions) return null;
  return { printing: form.printing, versions: form.versions.map((version) => ({ ...version, alert: form.alerts[version.variantId] ?? null })) };
}

/** Direction and state of the alerts of some versions, at most one for each. `versions` is a query with their `variant_id`. */
export async function alertsOf(q: Reader, owner: Subject, versions: Sql) {
  const { rows } = await sql<{ alertId: string; variantId: string; direction: Alert["direction"]; state: Alert["state"] }>`
    WITH ${watched(owner, sql`a.variant_id IN (${versions})`)}
    SELECT a.price_alert_id::text AS "alertId", a.variant_id::text AS "variantId", a.direction, a.state FROM (${oneForEach}) a`.execute(q);
  return rows;
}
