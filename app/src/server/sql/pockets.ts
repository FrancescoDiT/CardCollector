import "server-only";
import { sql, type Trx } from "../db.ts";

/** Each version without a pocket gets the first one after the last card. It is rule 3 of "Rules the app must follow" in `04-postgresql-schema.md`, word for word. */
export const givePockets = (trx: Trx, collection: string) => sql`
     INSERT INTO portfolio.binder_pocket (collection_id, page, pocket, variant_id)
     SELECT ${collection}, 1 + n.pos / 9, 1 + n.pos % 9, n.variant_id
       FROM (SELECT h.variant_id, row_number() OVER (ORDER BY min(i.added_at), min(p.collector_number COLLATE catalog.by_number), h.variant_id) - 1
                    + (SELECT coalesce(max((page - 1) * 9 + pocket), 0) FROM portfolio.binder_pocket WHERE collection_id = ${collection}) AS pos
               FROM portfolio.collection_item i
               JOIN portfolio.holding h USING (holding_id)
               JOIN catalog.printing_variant v USING (variant_id)
               JOIN catalog.printing p USING (printing_id)
              WHERE i.collection_id = ${collection}
                AND h.variant_id NOT IN (SELECT variant_id FROM portfolio.binder_pocket WHERE collection_id = ${collection})
              GROUP BY h.variant_id) n`.execute(trx);
