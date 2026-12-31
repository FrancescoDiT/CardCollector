// The movements with their card, for every page that shows some: the history, the rows of a file, the page of a card (WU-46), the deleted accounts (WU-53).
import "server-only";
import type { z } from "zod";
import type { Copy, Movement } from "@/contracts/copies.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, money } from "../sql/price.ts";
import { ofCopy, printingBrief } from "../sql/printing.ts";
import { versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

/** The shape `Copy` of the contracts, for rows `h` of `portfolio.holding`, `v` of `catalog.printing_variant` and `p` of `catalog.printing`. */
export const copyBrief = (viewer: Looks) => sql<z.input<typeof Copy>>`jsonb_build_object(
  'holdingId', h.holding_id::text, 'printing', ${printingBrief(viewer, "p", ofCopy(sql`h.lang_code`))}, 'variantId', h.variant_id::text,
  'version', CASE WHEN EXISTS (SELECT 1 FROM catalog.printing_variant o WHERE o.printing_id = v.printing_id AND o.variant_id <> v.variant_id) THEN ${versionBrief("v")} END,
  'lang', h.lang_code, 'condition', h.condition_code)`;

/** The newest first, for a query that chooses the ids: rows `m` of `portfolio.movement`. */
export const newestFirst = sql`m.occurred_on DESC, m.created_at DESC, m.movement_id DESC`;

/** Up to a page of them, in the order received. What is not of this person, or is not there any more, is left out. */
export async function movementsOf({ userId }: Subject, viewer: Looks, ids: readonly string[]): Promise<z.input<typeof Movement>[]> {
  if (ids.length === 0) return [];
  const inItsDay = (value: ReturnType<typeof sql>) => amount(viewer, value, sql`m.occurred_on`, sql`m.currency`);
  const { rows } = await sql<z.input<typeof Movement>>`
    SELECT m.movement_id::text AS "movementId", m.occurred_on AS day, m.kind, m.delta AS change, ${copyBrief(viewer)} AS copy, m.note,
           CASE WHEN m.unit_price IS NOT NULL THEN jsonb_build_object('typed', ${money(sql`m.unit_price`, sql`m.currency`)},
             'amount', ${inItsDay(sql`m.unit_price`)}, 'total', ${inItsDay(sql`m.unit_price * m.delta`)}) END AS price
      FROM unnest(${ids}::bigint[]) WITH ORDINALITY chosen (movement_id, at) JOIN portfolio.movement m USING (movement_id) JOIN portfolio.holding h USING (holding_id)
      JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
     WHERE h.user_id = ${userId} ORDER BY chosen.at`.execute(db);
  return rows;
}
