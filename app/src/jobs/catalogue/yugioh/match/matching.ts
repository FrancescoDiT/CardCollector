// The products of an expansion next to the printings of a set (WU-12, steps 3 to 6). Nothing is written here.
import { sql, type Reader } from "@/server/db.ts";
import { gameId, sourceId } from "../../../sql.ts";
import { slugOf } from "../names.ts";
import type { Product } from "./products.ts";

export type CardSet = { setId: string; name: string };
export type Printing = { printingId: string; cardId: string; card: string; code: string; rarityId: number; rarity: string; art: string; variantIds: string[] };
/** A version that has now one of the products. It can also be of another set. */
export type Linked = { variantId: string; printingId: string; externalId: string };

export type Matching = {
  products: Product[];
  printings: Printing[];
  linked: Linked[];
  /** One product with that name, and one printing of that card: nobody has to choose. */
  sure: Map<Product, Printing>;
  /** The ones that a person confirms, with the printings among which to choose. */
  others: { product: Product; options: Printing[]; now: string | undefined }[];
};

/** `asked` is the number in the address of its page, or its English name. */
export async function findSet(db: Reader, asked: string): Promise<CardSet | undefined> {
  return (await sql<CardSet>`
    SELECT set_id::text AS "setId", name FROM catalog.card_set WHERE game_id = ${gameId("yugioh")} AND region = 'intl' AND (set_id::text = ${asked} OR slug = ${slugOf(asked)})`.execute(db)).rows[0];
}

export async function printingsOf(db: Reader, { setId }: CardSet): Promise<Printing[]> {
  const { rows } = await sql<Printing>`
    SELECT p.printing_id::text AS "printingId", c.card_id::text AS "cardId", c.name AS card, p.collector_number AS code, r.rarity_id AS "rarityId", r.name AS rarity, p.art_key AS art,
           ARRAY(SELECT variant_id::text FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id ORDER BY variant_id) AS "variantIds"
      FROM catalog.printing p JOIN catalog.card c USING (card_id) JOIN catalog.rarity r USING (rarity_id)
     WHERE p.set_id = ${setId} AND p.retired_on IS NULL ORDER BY p.collector_number, r.name, p.printing_id`.execute(db);
  return rows;
}

export type Expansion = { id: number; cards: number; products: number };

/** The expansions that have more cards of the set. Its reissues are among them, so a person looks at the first ones on the site. */
export function bestExpansions(products: readonly Product[], printings: readonly Printing[]): Expansion[] {
  const cards = new Set(printings.map(({ card }) => card));
  return [...Map.groupBy(products, ({ idExpansion }) => idExpansion)]
    .map(([id, own]) => ({ id, cards: new Set(own.map(({ name }) => name).filter((name) => cards.has(name))).size, products: own.length }))
    .filter((one) => one.cards > 0).sort((a, b) => b.cards - a.cards || a.products - b.products || a.id - b.id).slice(0, 10);
}

export async function compare(db: Reader, set: CardSet, expansion: string, all: readonly Product[]): Promise<Matching> {
  const products = all.filter(({ idExpansion }) => String(idExpansion) === expansion).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.idProduct - b.idProduct));
  if (products.length === 0) throw new Error(`no product has the expansion ${expansion}`);
  const printings = await printingsOf(db, set);
  const { rows: linked } = await sql<Linked>`
    SELECT r.variant_id::text AS "variantId", v.printing_id::text AS "printingId", r.external_id AS "externalId" FROM market.product_ref r JOIN catalog.printing_variant v USING (variant_id)
     WHERE r.source_id = ${sourceId("cardmarket")} AND r.external_id = ANY(${products.map(({ idProduct }) => String(idProduct))}::text[])`.execute(db);

  const byName = Map.groupBy(products, ({ name }) => name);
  const byCard = Map.groupBy(printings, ({ card }) => card);
  const sure = new Map<Product, Printing>();
  const others: Matching["others"] = [];
  for (const product of products) {
    const same = byCard.get(product.name) ?? [];
    if (same.length === 1 && byName.get(product.name)!.length === 1) sure.set(product, same[0]!);
    else {
      const now = linked.find(({ externalId }) => externalId === String(product.idProduct))?.printingId;
      // A name that is written in another way has only the printing that a person has given it.
      others.push({ product, now, options: printings.filter((one) => one.card === product.name || one.printingId === now) });
    }
  }
  return { products, printings, linked, sure, others };
}
