// The versions of each printing, and their products at the shops (WU-08, step 8).
import { sql, type Reader, type Trx } from "@/server/db.ts";
import type { Link, LinkSource } from "../../prices/links.ts";
import type { Stats } from "../../record.ts";
import { gameId, inParts, rowsOf } from "../../sql.ts";
import type { Place } from "./file.ts";
import { rowOf } from "./match.ts";

type Variant = { printing: string; finish: string; size: "standard" | "jumbo" };
const FINISHES: Readonly<Record<string, string>> = { nonfoil: "normal", foil: "foil", etched: "etched" };

/** Those of the English row and those of the Italian one: of some old sets the foil is listed only in Italian. */
const sourceFinishes = ({ en, it }: Place) => [...new Set([...(en?.finishes ?? []), ...(it?.finishes ?? [])])];

/** The versions of a card of the file. It has at least one, or nobody could add it. */
function variantsOf(place: Place, printing: string): Variant[] {
  const finishes = sourceFinishes(place).flatMap((finish) => FINISHES[finish] ?? []);
  return (finishes.length > 0 ? finishes : ["normal"]).map((finish) => ({ printing, finish, size: rowOf(place).oversized ? "jumbo" : "standard" }));
}

export async function writeVariants(trx: Trx, ids: ReadonlyMap<Place, string>, stats: Stats): Promise<void> {
  const variants = [...ids].flatMap(([place, id]) => variantsOf(place, id));
  let written = 0;
  for (const part of inParts(variants)) {
    // One that a merge has added by hand is listed now.
    const { numAffectedRows } = await sql`
      INSERT INTO catalog.printing_variant AS v (printing_id, finish, size) SELECT n.printing, n.finish, n.size FROM ${rowsOf(part, "printing bigint, finish text, size text")}
      ON CONFLICT (printing_id, finish, edition, detail, size) DO UPDATE SET is_manual = false WHERE v.is_manual`.execute(trx);
    written += Number(numAffectedRows ?? 0);
  }
  const unknown = [...new Set([...ids.keys()].flatMap(sourceFinishes).filter((finish) => !FINISHES[finish]))];
  Object.assign(stats, { versions: variants.length, versions_written: written, finishes_unknown: unknown });
}

export type SavedVariant = Variant & { variantId: string; isPlain: boolean; isManual: boolean };
/** All those of Magic. `isPlain`: as the source knows them, without an edition and a detail. */
export const savedVariants = async (from: Reader): Promise<SavedVariant[]> =>
  (await sql<SavedVariant>`
    SELECT v.variant_id::text AS "variantId", v.printing_id::text AS printing, v.finish, v.size, v.is_manual AS "isManual", v.edition = 'none' AND v.detail = '' AS "isPlain"
      FROM catalog.printing_variant v JOIN catalog.printing p USING (printing_id) WHERE p.game_id = ${gameId("magic")}`.execute(from)).rows;

/** Cardmarket has one product for the normal card and its foil, and nothing about the etched ones. Without an id in the file the saved link stays. */
const productOf = ({ products }: Place, source: LinkSource, finish: string): number | null =>
  finish === "etched" ? (source === "tcgplayer" ? products.etched : null) : products[source];

/** The links of the saved versions of these printings. One that was added by hand has none, unless the file lists it now. */
export function linksOf(source: LinkSource, ids: ReadonlyMap<Place, string>, saved: SavedVariant[]): Link[] {
  const places = new Map([...ids].map(([place, id]) => [id, place]));
  return saved.flatMap(({ variantId, printing, finish, size, isPlain, isManual }) => {
    const place = places.get(printing);
    const isListed = place !== undefined && (!isManual || (isPlain && variantsOf(place, printing).some((one) => one.finish === finish && one.size === size)));
    const product = isListed ? productOf(place, source, finish) : null;
    return product === null ? [] : [{ variantId, externalId: String(product) }];
  });
}
