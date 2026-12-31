import "server-only";
import type { z } from "zod";
import type { notEnoughFree } from "@/contracts/errors.ts";
import { sql, type Reader } from "../db.ts";
import type { Subject } from "../subject.ts";

/** The details of `notEnoughFree` for some records of `holding`: how many copies the person has, how many are free, and the collections that have the others. */
export async function notEnough(q: Reader, { userId }: Pick<Subject, "userId">, holdingIds: readonly string[]): Promise<z.input<typeof notEnoughFree>> {
  const { rows: [answer] } = await sql<z.input<typeof notEnoughFree>>`
    WITH mine AS (SELECT holding_id, quantity, allocated FROM portfolio.holding WHERE user_id = ${userId} AND holding_id = ANY (${holdingIds}::bigint[]))
    SELECT coalesce(sum(quantity - allocated), 0)::int AS free, coalesce(sum(quantity), 0)::int AS owned,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('collectionId', c.collection_id::text, 'name', c.name, 'copies', c.copies) ORDER BY lower(c.name), c.collection_id), '[]')
              FROM (SELECT k.collection_id, k.name, sum(i.quantity) AS copies FROM mine JOIN portfolio.collection_item i USING (holding_id) JOIN portfolio.collection k USING (collection_id)
                     GROUP BY k.collection_id) c) AS collections FROM mine`.execute(q);
  return answer!;
}
