// What a person puts around the cards, and the owned cards read one by one with the simplest query, to compare them with what the card list says.
import { db, sql } from "@/server/db.ts";
import type { Viewer } from "@/server/session.ts";

/** Two free copies of each kind, every card in six languages: more kinds than the small database has versions. */
export async function manyKinds({ userId }: Viewer, kinds: number): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`
    WITH kind AS (INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
                  SELECT ${userId}, variant_id, lang, 'NM' FROM catalog.printing_variant, unnest(ARRAY['it', 'en', 'fr', 'de', 'es', 'ja']) lang
                   ORDER BY 2, 3 LIMIT ${kinds} RETURNING holding_id)
    INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, 2, 'purchase' FROM kind RETURNING holding_id::text AS id`.execute(db);
  return rows.map(({ id }) => id);
}

export async function place({ userId }: Viewer, name: string): Promise<string> {
  const { rows: [made] } = await sql<{ id: string }>`INSERT INTO portfolio.place (user_id, name, kind) VALUES (${userId}, ${name}, 'box') RETURNING place_id AS id`.execute(db);
  return made!.id;
}
export const putFree = (holding: string, where: string | null) => sql`UPDATE portfolio.holding SET place_id = ${where} WHERE holding_id = ${holding}`.execute(db);

export async function collection({ userId }: Viewer, name: string, inside: [holding: string, copies: number][], at: string | null = null): Promise<string> {
  const { rows: [made] } = await sql<{ id: string }>`
    INSERT INTO portfolio.collection (user_id, name, hue, place_id) VALUES (${userId}, ${name}, 210, ${at}) RETURNING collection_id AS id`.execute(db);
  for (const [holding, copies] of inside) await sql`INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity) VALUES (${made!.id}, ${holding}, ${copies})`.execute(db);
  return made!.id;
}

/** Some copies that are kept together. "free" is the collection of the free copies of a card that is in some collection too: no choice names it. */
type Part = { collection: string; place: string; copies: number };
export type Row = {
  id: string; variant: string; printing: string; game: string; set: string; released: string | null; rarity: string | null; lang: string; condition: string; finish: string;
  quantity: number; free: number; place: string; cents: number | null; words: string; name: string; number: string;
  /** The turn in which its last copies came in. */
  added: number;
  parts: Part[];
};

export async function rowsOf({ userId }: Viewer): Promise<Row[]> {
  const { rows } = await sql<Omit<Row, "parts"> & { inside: Part[] }>`
    SELECT h.holding_id::text AS id, v.variant_id::text AS variant, p.printing_id::text AS printing, g.code AS game, e.set_id::text AS set, e.released_on AS released,
           (SELECT rarity_id::text FROM catalog.rarity WHERE rarity_id = p.rarity_id AND code <> 'unknown') AS rarity,
           h.lang_code AS lang, h.condition_code AS condition, v.finish || '-' || v.edition AS finish, h.quantity, h.quantity - h.allocated AS free,
           coalesce(h.place_id::text, 'none') AS place,
           (SELECT (reference_price * 100)::int FROM market.price_current WHERE variant_id = v.variant_id) AS cents, s.words, s.order_en AS name, s.order_number AS number,
           (SELECT count(*)::int FROM portfolio.movement a,
                   (SELECT created_at, movement_id FROM portfolio.movement WHERE holding_id = h.holding_id AND delta > 0 ORDER BY 1 DESC, 2 DESC LIMIT 1) last
             WHERE (a.created_at, a.movement_id) <= (last.created_at, last.movement_id)) AS added,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('collection', c.collection_id::text, 'place', coalesce(c.place_id::text, 'none'), 'copies', i.quantity)), '[]')
              FROM portfolio.collection_item i JOIN portfolio.collection c USING (collection_id) WHERE i.holding_id = h.holding_id) AS inside
      FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set e USING (set_id)
      JOIN catalog.game g ON g.game_id = p.game_id JOIN catalog.printing_search s USING (printing_id)
     WHERE h.user_id = ${userId} AND h.quantity > 0`.execute(db);
  const spare = ({ free, place }: Pick<Row, "free" | "place">, collection: string): Part[] => (free > 0 ? [{ collection, place, copies: free }] : []);
  return rows.map(({ inside, ...row }) => ({ ...row, parts: [...inside, ...spare(row, inside.length === 0 ? "none" : "free")] }));
}
