// The prices that were reached, for the bell and for the overview (WU-50, step 9). The nightly check writes them, and a line goes away when it is read and old.
import "server-only";
import type { z } from "zod";
import type { AlertNotice, NoticeKey, WishNotice } from "@/contracts/notices.ts";
import type { Scope } from "../catalogue/find.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql, type Trx } from "../db.ts";
import type { Viewer } from "../session.ts";
import { money } from "../sql/price.ts";
import { printingBrief, toGet } from "../sql/printing.ts";
import { versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { versionShown } from "./wished.ts";

export type PricesReached = { alerts: z.input<typeof AlertNotice>[]; wishes: z.input<typeof WishNotice>[]; unread: number };

const MOST = 60;
/** A line that was read stays for some weeks. */
const recent = (row: string) => sql`${sql.ref(`${row}.triggered_on`)} >= current_date - 30`;

/** Two parts of a query, with a row for each line: `alert`, and `wish` with all the wishes for one card that were reached on the same day. */
const lines = async ({ userId }: Subject, game: Scope) => {
  const inGame = await ofGame(game);
  return sql`
    alert AS (
      SELECT a.*, v.printing_id, a.read_at IS NULL AS unread
        FROM portfolio.price_alert a JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
       WHERE a.user_id = ${userId} AND a.triggered_on IS NOT NULL AND (a.read_at IS NULL OR ${recent("a")}) AND ${inGame}),
    wish AS (
      SELECT w.printing_id, w.triggered_on, bool_or(w.read_at IS NULL) AS unread, count(*)::int AS wishes, max(w.wishlist_item_id) AS newest,
             (array_agg(w.wishlist_item_id ORDER BY market.convert(w.triggered_price, w.currency, 'EUR', w.triggered_on), w.wishlist_item_id))[1] AS cheapest,
             count(w.variant_id) = count(*) AND count(DISTINCT w.variant_id) = 1 AS same_version
        FROM portfolio.wishlist_item w JOIN catalog.printing p USING (printing_id)
       WHERE w.user_id = ${userId} AND w.triggered_on IS NOT NULL AND ${inGame}
       GROUP BY w.printing_id, w.triggered_on HAVING bool_or(w.read_at IS NULL) OR ${recent("w")})`;
};
const unread = sql`((SELECT count(*) FROM alert WHERE unread) + (SELECT count(*) FROM wish WHERE unread))::int`;

/**
 * The lines of the two kinds, 60 at most for each. The unread ones are chosen first, or the ones after the first 60 would never be on the screen: a line that was read
 * keeps its place for a month. Then they are shown from the newest. `unread` counts all of them.
 */
export async function pricesReached(owner: Subject, viewer: Viewer, game: Scope): Promise<PricesReached> {
  if (!viewer.settings["notice.prices"]) return { alerts: [], wishes: [], unread: 0 };
  const { rows: [found] } = await sql<PricesReached>`
    WITH ${await lines(owner, game)}
    SELECT ${unread} AS unread,
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'key', jsonb_build_object('kind', 'alert', 'alertId', a.price_alert_id::text, 'day', a.triggered_on), 'unread', a.unread, 'printing', ${printingBrief(viewer, "p", toGet())},
                'variantId', a.variant_id::text,
                'version', CASE WHEN (SELECT count(*) FROM catalog.printing_variant o WHERE o.printing_id = a.printing_id) > 1 THEN ${versionBrief("v")} END,
                'price', ${money(sql`a.triggered_price`, sql`a.currency`)}, 'limit', ${money(sql`a.threshold`, sql`a.currency`)}, 'direction', a.direction)
              ORDER BY a.triggered_on DESC, a.price_alert_id DESC), '[]')
         FROM (SELECT * FROM alert ORDER BY unread DESC, triggered_on DESC, price_alert_id DESC LIMIT ${MOST}) a
         JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p ON p.printing_id = a.printing_id) AS alerts,
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'key', jsonb_build_object('kind', 'wish', 'printingId', l.printing_id::text, 'day', l.triggered_on), 'unread', l.unread, 'printing', ${printingBrief(viewer, "p", toGet())},
                'variantId', t.variant_id::text, 'version', CASE WHEN l.same_version AND t.versions > 1 THEN ${versionBrief("v")} END,
                'price', ${money(sql`w.triggered_price`, sql`w.currency`)}, 'limit', ${money(sql`w.max_price`, sql`w.currency`)}, 'wishes', l.wishes)
              ORDER BY l.triggered_on DESC, l.newest DESC), '[]')
         FROM (SELECT * FROM wish ORDER BY unread DESC, triggered_on DESC, newest DESC LIMIT ${MOST}) l
         JOIN portfolio.wishlist_item w ON w.wishlist_item_id = l.cheapest JOIN catalog.printing p ON p.printing_id = l.printing_id
        CROSS JOIN LATERAL ${versionShown(owner)} t JOIN catalog.printing_variant v ON v.variant_id = t.variant_id) AS wishes`.execute(db);
  return found!;
}

/** Only the number of `pricesReached`, for the bell on every page. */
export async function unreadPrices(owner: Subject, viewer: Viewer, game: Scope): Promise<number> {
  if (!viewer.settings["notice.prices"]) return 0;
  const { rows: [found] } = await sql<{ unread: number }>`WITH ${await lines(owner, game)} SELECT ${unread} AS unread`.execute(db);
  return found!.unread;
}

/** Marks some lines as read. The keys of the other kinds of notice are not for here. The day is asked too, so the line of yesterday never hides the one of today. */
export async function markPricesRead(trx: Trx, userId: string, keys: readonly z.output<typeof NoticeKey>[]) {
  const alerts = keys.filter((key) => key.kind === "alert");
  const wishes = keys.filter((key) => key.kind === "wish");
  const mark = (table: string, column: string, ids: string[], days: string[]) => sql`
    UPDATE ${sql.table(`portfolio.${table}`)} t SET read_at = now() FROM unnest(${ids}::bigint[], ${days}::date[]) AS n (id, day)
     WHERE t.user_id = ${userId} AND ${sql.ref(`t.${column}`)} = n.id AND t.triggered_on = n.day AND t.read_at IS NULL`.execute(trx);
  if (alerts.length > 0) await mark("price_alert", "price_alert_id", alerts.map(({ alertId }) => alertId), alerts.map(({ day }) => day));
  if (wishes.length > 0) await mark("wishlist_item", "printing_id", wishes.map(({ printingId }) => printingId), wishes.map(({ day }) => day));
}
