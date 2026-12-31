// The two lists at the end of the page of a card, in pages: what happened to its copies, and the same card elsewhere (WU-46, step 4).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/card-page.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { movementsOf, newestFirst } from "../copies/movements.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, priceOf } from "../sql/price.ts";
import { printingBrief, sameCards } from "../sql/printing.ts";
import { versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type Movements = z.input<typeof contracts.movements.output>;
type Others = z.input<typeof contracts.otherPrintings.output>;

const pagesOf = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));
const known = (printingId: string) => sql`EXISTS (SELECT 1 FROM catalog.printing WHERE printing_id = ${printingId})`;

/** Also of the kinds of copy that are gone. Null when the card does not exist. */
export async function movementsPage(owner: Subject, viewer: Looks, printingId: string, page: number): Promise<Movements | null> {
  const { rows: [found] } = await sql<{ known: boolean; total: number; ids: string[] }>`
    WITH mine AS MATERIALIZED (
      SELECT m.movement_id, m.occurred_on, m.created_at FROM catalog.printing_variant v JOIN portfolio.holding h USING (variant_id) JOIN portfolio.movement m USING (holding_id)
       WHERE v.printing_id = ${printingId} AND h.user_id = ${owner.userId})
    SELECT ${known(printingId)} AS known, (SELECT count(*)::int FROM mine) AS total,
           ARRAY(SELECT m.movement_id::text FROM mine m ORDER BY ${newestFirst} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}) AS ids`.execute(db);
  const { total, ids } = found!;
  if (!found!.known) return null;
  // The page is about one card, so its rows do not say which one it is.
  const items = (await movementsOf(owner, viewer, ids)).map(({ copy: { printing: _, ...copy }, ...movement }) => ({ ...movement, copy }));
  return { items, page, pages: pagesOf(total), total };
}

/** The newest release first, and before them what has no day of release yet. Withdrawn cards stay out, and so do those without a version, which have no page. */
export async function otherPrintingsPage(owner: Subject, viewer: Looks, printingId: string, page: number): Promise<Others | null> {
  const first = (page - 1) * PAGE_SIZE;
  const { rows: [found] } = await sql<{ known: boolean; total: number; items: Others["items"] }>`
    WITH other AS MATERIALIZED (
      SELECT p.printing_id, row_number() OVER (ORDER BY coalesce(p.released_on, s.released_on) DESC, p.collector_number COLLATE catalog.by_number, p.printing_id) AS at
        FROM catalog.printing p JOIN catalog.card_set s USING (set_id)
       WHERE p.card_id IN ${sameCards(sql`(SELECT card_id FROM catalog.printing WHERE printing_id = ${printingId})`)} AND p.printing_id <> ${printingId} AND p.retired_on IS NULL
         AND EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id))
    SELECT ${known(printingId)} AS known, (SELECT count(*)::int FROM other) AS total,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('printing', ${printingBrief(viewer, "p")}, 'price', ${amount(viewer, sql`price.eur`)}, 'copies', (
                     SELECT coalesce(sum(h.quantity), 0) FROM catalog.printing_variant v JOIN portfolio.holding h USING (variant_id) WHERE v.printing_id = p.printing_id AND h.user_id = ${owner.userId}))
                   ORDER BY other.at), '[]')
              FROM other JOIN catalog.printing p USING (printing_id)
             CROSS JOIN LATERAL (SELECT v.variant_id FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id ORDER BY ${versionOrder("v")} LIMIT 1) usual
              LEFT JOIN LATERAL ${priceOf(owner, sql`usual.variant_id`)} price ON true
             WHERE other.at > ${first} AND other.at <= ${first + PAGE_SIZE}) AS items`.execute(db);
  const { total, items } = found!;
  return found!.known ? { items, page, pages: pagesOf(total), total } : null;
}
