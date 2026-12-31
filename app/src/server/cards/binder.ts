// The card list as a binder: a pocket for each version, nine on a page (WU-44, step 5).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/cards.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount } from "../sql/price.ts";
import { ofCopy, printingBrief, tellsOf } from "../sql/printing.ts";
import { versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { orderOf, rowsOf, summaryOf, type Asked, type Summary } from "./owned-cards.ts";

type Pocket = z.input<typeof contracts.CardPocket>;
type Sheet = z.input<typeof contracts.binder.output>["sheets"][number];

const ON_A_PAGE = 9;

/** Some pages, with the totals of the list. A pocket has only the copies that pass, and shows the kind with the most of them. Their sum gives its place, and its newest copy. */
export async function binderPages(subject: Subject, viewer: Looks, asked: Asked, { from, pages }: { from: number; pages: number }) {
  const first = (from - 1) * ON_A_PAGE;
  const { rows } = await sql<Omit<Pocket, "tells"> & { summary: Summary; pockets: number; variantId: string | null }>`
    WITH passing AS MATERIALIZED (${await rowsOf(subject, viewer, asked)}),
    pocket AS MATERIALIZED (
      SELECT DISTINCT ON (c.variant_id) c.variant_id AS id, c.printing_id, c.by_name, c.lang_code, c.eur, c.set_id, c.order_number,
             sum(c.copies) OVER same AS quantity, sum(c.eur * c.copies) OVER same AS worth
             ${asked.sort === "added" ? sql`, max(c.added) OVER same AS added` : sql``} ${asked.sort === "number" ? sql`, c.released_on` : sql``}
        FROM passing c JOIN market.card_condition q USING (condition_code)
      WINDOW same AS (PARTITION BY c.variant_id)
       ORDER BY c.variant_id, c.copies DESC, q.sort_order, c.id),
    page AS (SELECT c.*, row_number() OVER (ORDER BY ${orderOf(asked)}) AS at FROM pocket c ORDER BY at LIMIT ${pages * ON_A_PAGE} OFFSET ${first})
    SELECT t.summary, (SELECT count(*)::int FROM pocket) AS pockets, c.id AS "variantId", ${printingBrief(viewer, "p", ofCopy(sql`c.lang_code`))} AS printing,
           ${versionBrief("v")} AS version,
           c.lang_code AS lang, c.quantity::int AS copies, ${amount(viewer, sql`c.eur`)} AS price
      FROM (SELECT ${summaryOf(viewer)} AS summary FROM passing c) t LEFT JOIN page c ON true
      LEFT JOIN catalog.printing_variant v ON v.variant_id = c.id LEFT JOIN catalog.printing p ON p.printing_id = c.printing_id
     ORDER BY c.at`.execute(db);
  const { summary, pockets } = rows[0]!;
  const ids = rows.flatMap(({ variantId }) => variantId ?? []);
  const inside = sql`SELECT c.variant_id FROM (${await rowsOf(subject, viewer, { ...asked, sort: "name" }, false)}) c`;
  const tells = ids.length > 0 ? await tellsOf(db, ids, inside) : new Map<string, Pocket["tells"]>();
  const shown = ids.map((id, i): Pocket => {
    const { printing, version, lang, copies, price } = rows[i]!;
    return { printing, version, lang, copies, price, tells: tells.get(id) ?? [] };
  });
  const sheets = Array.from({ length: Math.ceil(shown.length / ON_A_PAGE) }, (_, i): Sheet => ({ page: from + i, pockets: shown.slice(i * ON_A_PAGE, (i + 1) * ON_A_PAGE) }));
  return { sheets, pages: Math.max(1, Math.ceil(pockets / ON_A_PAGE)), pockets, summary };
}
