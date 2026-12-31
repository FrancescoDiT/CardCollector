// The versions in the database, and their links to the products of Cardmarket and TCGplayer.
import { sql, type Reader, type Trx } from "@/server/db.ts";
import type { Link, LinkSource } from "../../prices/links.ts";
import { rowsOf, sourceId } from "../../sql.ts";
import { keyOf, wordsOf, type SavedVersion, type Version } from "./versions.ts";

/** What is written for a card, by its id in the source. */
export type Plan = { card: string; versions: Version[]; gone: SavedVersion[] };
export type Saved = ReadonlyMap<string, SavedVersion[]>;

/** The saved versions of some cards, by the id of the card in the source. A version has no id of its own there: `variantId` says only its kind. */
export async function savedVersions(from: Reader, cards: string[]): Promise<Saved> {
  const products = (source: LinkSource) => sql`ARRAY(SELECT l.external_id FROM market.product_ref l JOIN ingest.source s USING (source_id) WHERE s.code = ${source} AND l.variant_id = v.variant_id)`;
  const { rows } = await sql<SavedVersion & { card: string }>`
    SELECT r.external_id AS card, v.variant_id::text AS "variantId", v.printing_id::text AS "printingId", v.finish, v.edition, v.detail, v.size, v.is_manual AS "isManual",
           v.attributes->>'tcgdex_variant_id' AS "sourceId", v.attributes ? 'unconfirmed' AS unconfirmed,
           json_build_object('cardmarket', ${products("cardmarket")}, 'tcgplayer', ${products("tcgplayer")}) AS products
      FROM catalog.printing_ref r JOIN catalog.printing_variant v USING (printing_id)
     WHERE r.source_id = ${sourceId("tcgdex")} AND r.external_id = ANY(${cards}::text[]) ORDER BY v.variant_id`.execute(from);
  return Map.groupBy(rows, ({ card }) => card);
}

/** Writes the versions, and deletes the made up ones that are gone and that nobody uses. Answers with the words of the used ones, which stay. */
export async function writeVersions(trx: Trx, plans: Plan[]): Promise<Record<string, string[]>> {
  const rows = plans.flatMap(({ card, versions }) =>
    versions.map(({ sourceId, unconfirmed, products: _, ...key }) => ({ card, ...key, attributes: { tcgdex_variant_id: sourceId, ...(unconfirmed && { unconfirmed }) } })));
  await sql`
    MERGE INTO catalog.printing_variant v
    USING (SELECT r.printing_id, n.* FROM ${rowsOf(rows, "card text, finish text, edition text, detail text, size text, attributes jsonb")}
             JOIN catalog.printing_ref r ON r.source_id = ${sourceId("tcgdex")} AND r.external_id = n.card) n
       ON v.printing_id = n.printing_id AND v.finish = n.finish AND v.edition = n.edition AND v.detail = n.detail AND v.size = n.size
    WHEN MATCHED AND NOT v.is_manual AND v.attributes <> (v.attributes - 'unconfirmed') || n.attributes THEN UPDATE SET attributes = (v.attributes - 'unconfirmed') || n.attributes
    WHEN NOT MATCHED THEN INSERT (printing_id, finish, edition, detail, size, attributes) VALUES (n.printing_id, n.finish, n.edition, n.detail, n.size, n.attributes)`.execute(trx);

  const gone = plans.flatMap((plan) => plan.gone.map(({ variantId }) => variantId));
  if (gone.length === 0) return {};
  const used = ["holding", "binder_pocket", "wishlist_item", "price_alert", "trade_exclusion"].map((table) => sql`EXISTS (SELECT 1 FROM ${sql.table(`portfolio.${table}`)} u WHERE u.variant_id = v.variant_id)`);
  const { rows: deleted } = await sql<{ id: string }>`
    DELETE FROM catalog.printing_variant v WHERE v.variant_id = ANY(${gone}::bigint[]) AND NOT (${sql.join(used, sql` OR `)}) RETURNING v.variant_id::text AS id`.execute(trx);
  const ids = new Set(deleted.map(({ id }) => id));
  const kept = plans.map(({ card, gone }) => [card, gone.filter(({ variantId }) => !ids.has(variantId)).map(wordsOf)] as const);
  return Object.fromEntries(kept.filter(([, words]) => words.length > 0));
}

/**
 * One link for each version that is saved and has a product: the one that it has already, otherwise the lowest. The order of the source changes, and with
 * another link the history of the prices would go away. Without a product in the answer the saved link stays.
 */
export const linksOf = (plans: Plan[], saved: Saved, source: LinkSource): Link[] =>
  plans.flatMap(({ card, versions }) =>
    versions.flatMap(({ products, ...version }) => {
      const mine = saved.get(card)?.find((one) => keyOf(one) === keyOf(version));
      const ids = products[source];
      return mine && ids.length > 0 ? [{ variantId: mine.variantId, externalId: mine.products[source].find((id) => ids.includes(id)) ?? ids[0]! }] : [];
    }));

/** The products of Cardmarket that cards of these sets share with other cards, with all their cards: the price can be the one of the other. */
export async function sharedProducts(from: Reader, sets: string[]): Promise<Record<string, string[]>> {
  const { rows } = await sql<{ product: string; cards: string[] }>`
    SELECT l.external_id AS product, array_agg(DISTINCT r.external_id) AS cards
      FROM market.product_ref l JOIN ingest.source s USING (source_id) JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
      JOIN catalog.printing_ref r ON r.printing_id = p.printing_id AND r.source_id = ${sourceId("tcgdex")} JOIN catalog.set_ref t ON t.set_id = p.set_id AND t.source_id = ${sourceId("tcgdex")}
     WHERE s.code = 'cardmarket' GROUP BY l.external_id HAVING count(DISTINCT p.printing_id) > 1 AND bool_or(t.external_id = ANY(${sets}::text[]))
     ORDER BY l.external_id`.execute(from);
  return Object.fromEntries(rows.map(({ product, cards }) => [product, cards]));
}
