// Which owned cards pass the filters. The list, its totals, the binder, the selection and the saved filters all start here, so their numbers agree (WU-44, step 2).
// `s` is always a kind of copy that the person has, with its card, and `part` some of its copies that are kept together.
import "server-only";
import type { RawBuilder } from "kysely";
import type { Filters } from "@/contracts/cards.ts";
import { sql } from "../db.ts";
import { found } from "../sql/search.ts";
import type { Subject } from "../subject.ts";

type Sql = RawBuilder<unknown>;

/** A new card can be without its line in `printing_search`, when the refresh has failed. It stays in the list, and only a search does not find it. */
export const owned = ({ userId }: Subject) => sql`(
  SELECT h.holding_id, h.variant_id, h.lang_code, h.condition_code, h.quantity, h.allocated, coalesce(h.place_id, 0) AS place, v.printing_id, v.finish || '-' || v.edition AS finish,
         p.game_id, p.set_id, p.rarity_id, line.words, line.order_it, line.order_en, line.order_number
    FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) LEFT JOIN catalog.printing_search line USING (printing_id)
   WHERE h.user_id = ${userId} AND h.quantity > 0) s`;

/**
 * The copies of each collection, which are where it is, and the free ones. 0 is the choice "none". It is about cards that are in no collection at all,
 * so the free copies of a card that is in one have NULL, and no choice finds them.
 */
export const parts = ({ userId }: Subject) => sql`(
  SELECT i.holding_id, i.quantity AS copies, i.collection_id AS collection, coalesce(c.place_id, 0) AS place
    FROM portfolio.collection c JOIN portfolio.collection_item i USING (collection_id) WHERE c.user_id = ${userId}
  UNION ALL
  SELECT holding_id, quantity - allocated, CASE WHEN allocated = 0 THEN 0 END, coalesce(place_id, 0)
    FROM portfolio.holding WHERE user_id = ${userId} AND quantity > allocated) part`;

/** One of the chosen values, or true without any. */
const oneOf = (column: Sql, values: readonly string[], type: "bigint" | "int" | "text" = "bigint") =>
  values.length === 0 ? sql`true` : sql`${column} = ANY (${values.map((value) => (value === "none" ? "0" : value))}::${sql.raw(type)}[])`;

export const inCollections = ({ collections }: Filters) => oneOf(sql`part.collection`, collections);
export const inPlaces = ({ places }: Filters) => oneOf(sql`part.place`, places);
/** The free copy has to be in one of the chosen places. This chooses cards, and does not change how many of their copies count. */
export const hasFree = ({ places }: Filters) => sql`(s.quantity > s.allocated AND ${oneOf(sql`s.place`, places)})`;

/** The filters about the whole card, each with its condition. `around` is another text where the words can be. */
export const aboutTheCard = ({ query, sets, languages, rarities, conditions, finishes }: Filters, around?: Sql) => ({
  query: found(query, { extra: around }),
  sets: oneOf(sql`s.set_id`, sets),
  languages: oneOf(sql`s.lang_code`, languages, "text"),
  rarities: oneOf(sql`s.rarity_id`, rarities, "int"),
  conditions: oneOf(sql`s.condition_code`, conditions, "text"),
  finishes: oneOf(sql`s.finish`, finishes, "text"),
});

type Asked = { filters: Filters; inGame: Sql; around?: Sql };

/** What passes, for a query of its own: FROM and WHERE, and how many copies of each row `s` count. `rows` and `kept` can be what the query around has already read. */
export function passing(subject: Subject, { filters, inGame, around }: Asked, { rows, kept }: { rows: Sql; kept: Sql } = { rows: owned(subject), kept: parts(subject) }) {
  const somewhere = filters.collections.length + filters.places.length > 0;
  const inside = sql`JOIN (
    SELECT part.holding_id, sum(part.copies)::int AS copies FROM ${kept} WHERE ${inCollections(filters)} AND ${inPlaces(filters)} GROUP BY part.holding_id) inside USING (holding_id)`;
  return {
    from: somewhere ? sql`${rows} ${inside}` : rows,
    where: sql`${sql.join([inGame, ...(filters.free ? [hasFree(filters)] : []), ...Object.values(aboutTheCard(filters, around))], sql` AND `)}`,
    copies: somewhere ? sql`inside.copies` : sql`s.quantity`,
  };
}
