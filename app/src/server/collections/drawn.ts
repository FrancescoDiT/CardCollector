// What is drawn of the cards and of the missing places, only for the ones on the screen, with one query for each kind of detail (WU-47, step 4).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/collections.ts";
import type { MissingPlace, Pocket, Row } from "@/contracts/collections.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount, priceOf } from "../sql/price.ts";
import { ofCopy, printingBrief, rarityTells, tellsOf, toGet } from "../sql/printing.ts";
import { versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import type { Card, Place } from "./view.ts";

type CardPocket = Extract<z.input<typeof Pocket>, { kind: "card" }>;
type Copies = Extract<z.input<typeof Row>, { kind: "copies" }>;
type Missing = z.input<typeof MissingPlace>;
type Offered = z.input<typeof contracts.offer.output>["items"][number];

/** Records of `holding` with their card and the price of one copy, in the order received. */
const records = (owner: Subject, ids: readonly string[]) => sql`unnest(${ids}::bigint[]) WITH ORDINALITY AS o (holding_id, at)
  JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
  LEFT JOIN LATERAL ${priceOf(owner, sql`h.variant_id`, sql`h.lang_code`, sql`h.condition_code`)} price ON true`;
const card = (viewer: Looks) => sql`${versionBrief("v")} AS version, ${printingBrief(viewer, "p", ofCopy(sql`h.lang_code`))} AS printing, h.lang_code AS lang`;

/** The pockets of some versions, each with the picture and the price of the kind with the most copies. */
export async function cardPockets(q: Reader, owner: Subject, viewer: Looks, collection: string, cards: readonly Card[]): Promise<Map<Card, CardPocket>> {
  if (cards.length === 0) return new Map();
  const { rows } = await sql<Pick<CardPocket, "version" | "printing" | "lang" | "price">>`
    SELECT ${card(viewer)}, ${amount(viewer, sql`price.eur`)} AS price FROM ${records(owner, cards.map(({ main }) => main))} ORDER BY o.at`.execute(q);
  const inside = sql`SELECT h.variant_id FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id) WHERE i.collection_id = ${collection}`;
  const tells = await tellsOf(q, cards.map(({ v }) => v), inside);
  return new Map(cards.map((one, i) => [one, { kind: "card", ...rows[i]!, copies: one.copies, holdingId: one.kinds.length === 1 ? one.main : null, tells: tells.get(one.v) ?? [] }]));
}

/** The rows of the table, by record of `holding`. */
export async function copiesRows(q: Reader, owner: Subject, viewer: Looks, collection: string, holdingIds: readonly string[]): Promise<Map<string, Copies>> {
  if (holdingIds.length === 0) return new Map();
  const { rows } = await sql<Omit<Copies, "kind">>`
    SELECT h.holding_id::text AS "holdingId", ${card(viewer)}, h.condition_code AS condition, ${rarityTells("p")} AS "rarityTells", i.quantity AS copies, h.quantity - h.allocated AS free,
           ${amount(viewer, sql`price.eur`)} AS price, ${amount(viewer, sql`price.eur * i.quantity`)} AS value
      FROM ${records(owner, holdingIds)} JOIN portfolio.collection_item i ON i.collection_id = ${collection} AND i.holding_id = h.holding_id`.execute(q);
  return new Map(rows.map((row) => [row.holdingId, { kind: "copies", ...row }]));
}

/** The rows of the panel that adds cards, in the order received. */
export async function offeredRows(q: Reader, owner: Subject, viewer: Looks, holdingIds: readonly string[]): Promise<Offered[]> {
  if (holdingIds.length === 0) return [];
  const { rows } = await sql<Offered>`
    SELECT h.holding_id::text AS "holdingId", ${card(viewer)}, h.condition_code AS condition, ${rarityTells("p")} AS "rarityTells", ${amount(viewer, sql`price.eur`)} AS price,
           h.quantity - h.allocated AS free, l.name AS place, h.place_note AS note
      FROM ${records(owner, holdingIds)} LEFT JOIN portfolio.place l ON l.place_id = h.place_id ORDER BY o.at`.execute(q);
  return rows;
}

// ---------- the missing cards ----------

/** The rows `f` with the printings that fill some places. */
const fills = (places: readonly Place[]) => {
  const all = places.flatMap(({ position, printings }) => printings.map((printing) => [position, printing] as const));
  return sql`unnest(${all.map(([position]) => position)}::int[], ${all.map(([, printing]) => printing)}::bigint[]) AS f (position, printing_id)`;
};

/** For each empty place, by its position: the best kept free copy, or the name of a collection that has one when none is free. A place that the person has no card for is not there. */
export async function copiesFor(q: Reader, { userId }: Pick<Subject, "userId">, places: readonly Place[]): Promise<Map<number, Pick<Missing, "free" | "elsewhere">>> {
  if (places.length === 0) return new Map();
  const { rows } = await sql<{ position: number } & Pick<Missing, "free" | "elsewhere">>`
    WITH best AS MATERIALIZED (
      SELECT DISTINCT ON (f.position) f.position, h.holding_id, h.quantity > h.allocated AS is_free
        FROM ${fills(places)} JOIN catalog.printing_variant v USING (printing_id) JOIN portfolio.holding h USING (variant_id) JOIN market.card_condition d USING (condition_code)
       WHERE h.user_id = ${userId} AND h.quantity > 0 ORDER BY f.position, h.quantity = h.allocated, d.sort_order, h.holding_id)
    SELECT b.position, CASE WHEN b.is_free THEN b.holding_id::text END AS free,
           CASE WHEN NOT b.is_free THEN (SELECT k.name FROM portfolio.collection_item i JOIN portfolio.collection k USING (collection_id) WHERE i.holding_id = b.holding_id
                                          ORDER BY k.created_at, k.collection_id LIMIT 1) END AS elsewhere
      FROM best b`.execute(q);
  return new Map(rows.map(({ position, ...copy }) => [position, copy]));
}

/** The places of some missing cards, by position, with the lowest price of what fills each one. */
export async function missingPlaces(q: Reader, owner: Subject, viewer: Looks, places: readonly Place[]): Promise<Map<Place, Extract<z.input<typeof Row>, { kind: "missing" }>>> {
  if (places.length === 0) return new Map();
  const { rows } = await sql<Pick<Missing, "printing" | "rarityTells"> & { lowest: string | null }>`
    SELECT ${printingBrief(viewer, "p", toGet())} AS printing, ${rarityTells("p")} AS "rarityTells",
           (SELECT ${amount(viewer, sql`min(price.eur)`)} FROM ${fills(places)} JOIN catalog.printing_variant v USING (printing_id)
              LEFT JOIN LATERAL ${priceOf(owner, sql`v.variant_id`)} price ON true WHERE f.position = o.position) AS lowest
      FROM unnest(${places.map(({ position }) => position)}::int[], ${places.map(({ printing }) => printing)}::bigint[]) WITH ORDINALITY AS o (position, printing_id, at)
      JOIN catalog.printing p USING (printing_id) ORDER BY o.at`.execute(q);
  const copies = await copiesFor(q, owner, places);
  return new Map(places.map((place, i) => [place, { kind: "missing", free: null, elsewhere: null, ...rows[i]!, ...copies.get(place.position) }]));
}
