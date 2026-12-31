// The rows that the searches show, for ids that were already chosen.
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/catalogue.ts";
import type { PricedVersion } from "@/contracts/cards-in-common.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { cardName } from "../sql/name.ts";
import { amount, priceOf } from "../sql/price.ts";
import { printingBrief } from "../sql/printing.ts";
import { pricedVersions } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type FoundCard = z.input<typeof contracts.FoundCard>;
type PanelCard = z.input<typeof contracts.PanelCard>;

/** The copies that a person has of a row `p` of `catalog.printing`. ARRAY makes PostgreSQL start from the versions of the card, however many copies there are. */
const copies = ({ userId }: Subject) => sql<number>`(
  SELECT coalesce(sum(h.quantity), 0)::int FROM portfolio.holding h
   WHERE h.user_id = ${userId} AND h.variant_id = ANY (ARRAY(SELECT v.variant_id FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id)))`;

/** In the order received, or from the oldest expansion and by number. An id that is not in the catalogue is left out. */
const chosen = (ids: readonly string[]) => sql`unnest(${ids}::bigint[]) WITH ORDINALITY chosen (printing_id, at) JOIN catalog.printing p USING (printing_id)`;
const given = sql`chosen.at`;
const byExpansion = sql`(SELECT s.released_on FROM catalog.card_set s WHERE s.set_id = p.set_id) NULLS LAST, p.set_id, catalog.sort_key(p.collector_number) COLLATE "C",
  (SELECT r.sort_order FROM catalog.rarity r WHERE r.rarity_id = p.rarity_id), p.printing_id`;
type Order = "given" | "byExpansion";
const orderOf = (order: Order) => (order === "given" ? given : byExpansion);

const columns = (owner: Subject, viewer: Looks) => sql`
  ${printingBrief(viewer, "p")} AS brief, ${cardName({ ...viewer, language: viewer.language === "it" ? "en" : "it" }, "c")} AS other, p.artist, ${copies(owner)} AS copies,
  (SELECT count(*)::int FROM portfolio.wishlist_item w WHERE w.user_id = ${owner.userId} AND w.printing_id = p.printing_id) AS wishes,
  EXISTS (SELECT 1 FROM portfolio.price_alert a JOIN catalog.printing_variant v USING (variant_id) WHERE a.user_id = ${owner.userId} AND v.printing_id = p.printing_id) AS alert,
  ${amount(viewer, sql`cheapest.eur`)} AS lowest, cheapest.versions > 1 AS "manyVersions"`;
const from = (owner: Subject, ids: readonly string[]) => sql`${chosen(ids)} JOIN catalog.card c USING (card_id)
  CROSS JOIN LATERAL (SELECT min(price.eur) AS eur, count(*) AS versions
                        FROM catalog.printing_variant v LEFT JOIN LATERAL ${priceOf(owner, sql`v.variant_id`)} price ON true WHERE v.printing_id = p.printing_id) cheapest`;

type Row = Omit<FoundCard, keyof PanelCard | "otherName"> & Pick<PanelCard, "copies"> & { brief: Omit<PanelCard, "copies">; other: PanelCard["name"] };
const cardOf = ({ brief, other, artist, copies, wishes, alert, lowest, manyVersions }: Row): FoundCard => ({
  ...brief, otherName: other.text === brief.name.text ? null : other, artist, lowest, manyVersions, copies, wishes, alert,
});

export async function foundCards(owner: Subject, viewer: Looks, ids: readonly string[], order: Order = "given"): Promise<FoundCard[]> {
  if (ids.length === 0) return [];
  const { rows } = await sql<Row>`SELECT ${columns(owner, viewer)} FROM ${from(owner, ids)} ORDER BY ${orderOf(order)}`.execute(db);
  return rows.map(cardOf);
}

/** The same with all the versions. A card without any is left out, because nobody can register it. */
export async function cardsWithVersions(owner: Subject, viewer: Looks, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const { rows } = await sql<Row & { all: z.input<typeof PricedVersion>[] | null }>`
    SELECT ${columns(owner, viewer)}, ${pricedVersions(owner, viewer, "p")} AS "all" FROM ${from(owner, ids)} ORDER BY ${byExpansion}`.execute(db);
  return rows.flatMap((row) => (row.all ? { ...cardOf(row), versions: row.all } : []));
}

/** A row of the panel that opens with Command K. */
export async function panelCards(owner: Subject, viewer: Looks, ids: readonly string[]): Promise<PanelCard[]> {
  if (ids.length === 0) return [];
  const { rows } = await sql<{ brief: Omit<PanelCard, "copies">; copies: number }>`
    SELECT ${printingBrief(viewer, "p")} AS brief, ${copies(owner)} AS copies FROM ${chosen(ids)} ORDER BY ${given}`.execute(db);
  return rows.map(({ brief, copies }) => ({ ...brief, copies }));
}
