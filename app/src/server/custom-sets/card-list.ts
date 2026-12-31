// A custom set and its list as the database has them, for what changes them (WU-48, steps 3 to 7).
import "server-only";
import { sql, type Reader, type Trx } from "../db.ts";
import type { Subject } from "../subject.ts";

type Person = Pick<Subject, "userId">;

/** `createdAt` is a text that keeps the microseconds, because a set that comes back has the moment it had. */
export type CustomSet = { name: string; description: string | null; createdAt: string; cards: string[] };

/** Null when the person has no such set. */
export async function customSetOf(q: Reader, { userId }: Person, customSetId: string): Promise<CustomSet | null> {
  const { rows: [found] } = await sql<CustomSet>`
    SELECT c.name, c.description, c.created_at::text AS "createdAt",
           ARRAY(SELECT l.printing_id::text FROM portfolio.custom_set_card l WHERE l.custom_set_id = c.custom_set_id ORDER BY l.position, l.printing_id) AS cards
      FROM portfolio.custom_set c WHERE c.custom_set_id = ${customSetId} AND c.user_id = ${userId}`.execute(q);
  return found ?? null;
}

/**
 * Rule 18 of 04: the new list takes the place of the old one. False when a card does not exist, or has no version: nobody could own it. Copies of the cards that leave
 * have to be out of the collections already, or the database refuses the list.
 */
export async function writeList(trx: Trx, userId: string, customSetId: string, cards: readonly string[]): Promise<boolean> {
  const { numAffectedRows } = await sql`
    INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position)
    SELECT s.custom_set_id, n.printing_id, n.position FROM portfolio.custom_set s CROSS JOIN unnest(${cards}::bigint[]) WITH ORDINALITY AS n (printing_id, position)
     WHERE s.user_id = ${userId} AND s.custom_set_id = ${customSetId} AND EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE v.printing_id = n.printing_id)
    ON CONFLICT (custom_set_id, printing_id) DO UPDATE SET position = excluded.position`.execute(trx);
  await sql`
    DELETE FROM portfolio.custom_set_card l USING portfolio.custom_set s
     WHERE s.user_id = ${userId} AND s.custom_set_id = ${customSetId} AND l.custom_set_id = s.custom_set_id AND l.printing_id <> ALL (${cards}::bigint[])`.execute(trx);
  return Number(numAffectedRows) === cards.length;
}

export const writeTexts = (trx: Trx, customSetId: string, { name, description }: Pick<CustomSet, "name" | "description">) =>
  sql`UPDATE portfolio.custom_set SET name = ${name}, description = ${description} WHERE custom_set_id = ${customSetId}`.execute(trx);

/** The collections that complete a set, by name. */
export async function completing(q: Reader, { userId }: Person, customSetId: string): Promise<{ collectionId: string; name: string }[]> {
  const { rows } = await sql<{ collectionId: string; name: string }>`
    SELECT collection_id::text AS "collectionId", name FROM portfolio.collection
     WHERE user_id = ${userId} AND custom_set_id = ${customSetId} ORDER BY lower(name), collection_id`.execute(q);
  return rows;
}
