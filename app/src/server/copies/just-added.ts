// The list beside the form: the additions made from one of them on, as long as they are there and can be undone (WU-45, step 11).
import "server-only";
import type { z } from "zod";
import type { add, justAdded } from "@/contracts/copies.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, priceOf, total } from "../sql/price.ts";
import type { Subject } from "../subject.ts";
import { copyBrief } from "./movements.ts";
import { waitingDay } from "./waiting.ts";

type JustAdded = z.input<typeof justAdded.output>;
const MOST = 200;
const ADD: typeof add.name = "copies.add";

/** `since` is a change of the person. Null when it is not there any more: after about two days the clean up takes it away (WU-54). */
export async function addedSince(owner: Subject, viewer: Looks, since: string): Promise<JustAdded | null> {
  const { rows: [answer] } = await sql<JustAdded & { known: boolean }>`
    WITH first AS (SELECT made_at FROM portfolio.change WHERE user_id = ${owner.userId} AND change_id = ${since}
    ), added AS MATERIALIZED (
      SELECT c.change_id, c.made_at, c.before -> 'moves' AS moves, m.holding_id, m.delta, m.occurred_on, price.eur
        FROM first JOIN portfolio.change c ON c.user_id = ${owner.userId} AND c.made_at >= greatest(first.made_at, current_date - 1)
        JOIN portfolio.movement m ON m.movement_id = (c.before ->> 'movementId')::bigint JOIN portfolio.holding h ON h.holding_id = m.holding_id AND h.user_id = c.user_id
        LEFT JOIN LATERAL ${priceOf(owner, sql`h.variant_id`, sql`h.lang_code`, sql`h.condition_code`)} price ON true
       WHERE c.operation = ${ADD} AND c.undone_at IS NULL
    )
    SELECT EXISTS (SELECT 1 FROM first) AS known, ${waitingDay(owner)} AS "waitingFrom",
           (SELECT coalesce(sum(delta), 0)::int FROM added) AS copies, (SELECT ${total(viewer, sql`delta`, sql`eur`)} FROM added) AS value,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('changeId', a.change_id, 'copy', ${copyBrief(viewer)}, 'copies', a.delta, 'day', a.occurred_on,
                     'price', ${amount(viewer, sql`a.eur`)}, 'collection', (
                       SELECT jsonb_build_object('collectionId', k.collection_id::text, 'name', k.name, 'hue', coalesce(k.hue, 10))
                         FROM portfolio.collection_item i JOIN portfolio.collection k USING (collection_id)
                        WHERE i.holding_id = a.holding_id AND a.moves ? i.collection_id::text)) ORDER BY a.made_at DESC), '[]')
              FROM (SELECT * FROM added ORDER BY made_at DESC LIMIT ${MOST}) a JOIN portfolio.holding h USING (holding_id)
              JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)) AS items`.execute(db);
  const { known, ...list } = answer!;
  return known ? list : null;
}
