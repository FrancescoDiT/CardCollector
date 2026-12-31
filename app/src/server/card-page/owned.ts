// The owned copies of a card: their value, where they are, in which collections, and their photos (WU-46, step 3).
import "server-only";
import type { z } from "zod";
import type { copies } from "@/contracts/card-page.ts";
import { CardLanguage } from "@/contracts/values.ts";
import { takenBy } from "../collections/choose.ts";
import { averagePaid, steps, type Step } from "../copies/paid.ts";
import { db, sql } from "../db.ts";
import { photoBrief } from "../photos/rows.ts";
import type { Looks } from "../session.ts";
import { amount, priceOf, total } from "../sql/price.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";

type Copies = z.input<typeof copies.output>;
type Holding = Omit<Copies["holdings"][number], "averagePaid"> & { steps: Step[] };
type Row = Pick<Copies, "copies" | "free" | "value" | "past" | "hasCollections"> & { known: boolean; holdings: Holding[] };

/** The shape `PlaceBrief` of the contracts, for a row of `portfolio.place` that can be missing. */
const placeBrief = (place: string) => {
  const of = (column: string) => sql.ref(`${place}.${column}`);
  return sql`CASE WHEN ${of("place_id")} IS NOT NULL THEN jsonb_build_object('placeId', ${of("place_id")}::text, 'name', ${of("name")}, 'kind', ${of("kind")}) END`;
};

/** Null when the card does not exist. */
export async function copiesOf(owner: Subject, viewer: Looks, printingId: string): Promise<Copies | null> {
  const [{ rows: [found] }, collections] = await Promise.all([
    sql<Row>`
      SELECT EXISTS (SELECT 1 FROM catalog.printing WHERE printing_id = ${printingId}) AS known, EXISTS (SELECT 1 FROM portfolio.collection WHERE user_id = ${owner.userId}) AS "hasCollections",
             coalesce(sum(o.quantity), 0)::int AS copies, coalesce(sum(o.free), 0)::int AS free, ${total(viewer, sql`o.quantity`, sql`o.eur`)} AS value,
             coalesce(jsonb_agg(o.kind || jsonb_build_object(
               'copies', o.quantity, 'free', o.free, 'value', ${amount(viewer, sql`o.quantity * o.eur`)}, 'steps', ${steps(viewer, sql`o.holding_id`)},
               -- without free copies the place says nothing: the others are where their collections are
               'place', CASE WHEN o.free > 0 THEN (SELECT ${placeBrief("l")} || jsonb_build_object('note', o.place_note) FROM portfolio.place l WHERE l.place_id = o.place_id) END,
               'collections', (SELECT coalesce(jsonb_agg(jsonb_build_object('collectionId', k.collection_id::text, 'name', k.name, 'hue', coalesce(k.hue, 10), 'copies', i.quantity,
                                                                            'place', ${placeBrief("l")}) ORDER BY lower(k.name), k.collection_id), '[]')
                                 FROM portfolio.collection_item i JOIN portfolio.collection k USING (collection_id) LEFT JOIN portfolio.place l ON l.place_id = k.place_id
                                WHERE i.holding_id = o.holding_id)) ORDER BY o.at) FILTER (WHERE o.quantity > 0), '[]') AS holdings,
             coalesce(jsonb_agg(o.kind ORDER BY o.at) FILTER (WHERE o.quantity = 0 AND o.kind -> 'photos' <> '[]'), '[]') AS past
        FROM (SELECT h.holding_id, h.quantity, h.quantity - h.allocated AS free, h.place_id, h.place_note, price.eur,
                     jsonb_build_object('holdingId', h.holding_id::text, 'version', ${versionBrief("v")}, 'lang', h.lang_code, 'condition', h.condition_code,
                       'photos', (SELECT coalesce(jsonb_agg(${photoBrief("f")} ORDER BY f.added_at, f.photo_id), '[]') FROM portfolio.holding_photo f WHERE f.holding_id = h.holding_id)) AS kind,
                     row_number() OVER (ORDER BY ${versionOrder("v")}, array_position(${CardLanguage.options}::text[], h.lang_code), d.sort_order, h.holding_id) AS at
                FROM catalog.printing_variant v JOIN portfolio.holding h USING (variant_id) JOIN market.card_condition d USING (condition_code)
                LEFT JOIN LATERAL ${priceOf(owner, sql`h.variant_id`, sql`h.lang_code`, sql`h.condition_code`)} price ON true
               WHERE v.printing_id = ${printingId} AND h.user_id = ${owner.userId}) o`.execute(db),
    takenBy(owner, viewer, printingId),
  ]);
  const { known, holdings, ...rest } = found!;
  return known ? { ...rest, holdings: holdings.map(({ steps, ...holding }) => ({ ...holding, averagePaid: averagePaid(steps) })), takenBy: collections } : null;
}
