import "server-only";
import { sql } from "../db.ts";
import type { Subject } from "../subject.ts";

/**
 * When the last copies of each kind came in, in `added`: the moment of the registration, not the day given to the copy. The number of the movement only decides
 * between equal moments, because an import that joins two records writes their movements again, with new numbers and the old moments.
 */
export const lastAdded = ({ userId }: Subject) => sql`(
  SELECT DISTINCT ON (arrival.holding_id) arrival.holding_id, (arrival.created_at, arrival.movement_id) AS added
    FROM portfolio.movement arrival
   WHERE arrival.delta > 0 AND arrival.holding_id IN (SELECT holding_id FROM portfolio.holding WHERE user_id = ${userId})
   ORDER BY arrival.holding_id, arrival.created_at DESC, arrival.movement_id DESC)`;
