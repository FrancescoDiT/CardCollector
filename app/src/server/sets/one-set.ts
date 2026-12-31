// The cards of one expansion. The checklist, the completion, the text of the missing cards and the wishes for them read the same rows, so they never give different numbers (WU-49, step 4).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/sets.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { cardName } from "../sql/name.ts";
import { placeKey } from "../sql/places-of-a-set.ts";
import { amount, priceOf, total } from "../sql/price.ts";
import { numberOf, printingBrief, rarityTells, toGet } from "../sql/printing.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { wishesOf, type Wished } from "../wishes/add-and-remove.ts";
import { placesIn } from "./places.ts";

export type CountBy = z.output<typeof contracts.CountBy>;
/** What a query is about: the set, how its cards are counted, and the wishes that the person has for them. */
type Asked = { setId: string; countBy: CountBy; wishes?: readonly Wished[] };

/** The wishes for the cards of a set. They are read before the other queries, because PostgreSQL does not know how many they are, and joined to a large set they take half a second. */
export const wishesIn = (q: Reader, person: Subject, setId: string) => wishesOf(q, person, sql`SELECT printing_id FROM catalog.printing WHERE set_id = ${setId}`);

/**
 * Whether a wish would fill the row of a version. By place a wish for any version of the card is enough, otherwise it has to be for this one or for any.
 * The two cases stay apart: `IN` with a NULL inside is never false, and one wish for any version would mark every card.
 */
function isWished(countBy: CountBy, wishes: readonly Wished[]) {
  const of = (some: readonly Wished[], id: "printingId" | "variantId") => sql`(SELECT unnest(${some.map((wish) => wish[id])}::bigint[]))`;
  if (countBy === "place") return sql<boolean>`p.printing_id IN ${of(wishes, "printingId")}`;
  const forAny = (wish: Wished) => wish.variantId === null;
  return sql<boolean>`(v.variant_id IN ${of(wishes.filter((wish) => !forAny(wish)), "variantId")} OR p.printing_id IN ${of(wishes.filter(forAny), "printingId")})`;
}

/**
 * Three parts of a query. `mine` are the copies of the person in the set, with their prices. `versions` has a row for each version of its cards, `listed` when the source still
 * has the card. `slots` has a row for each thing to have, a place or a listed version: `shown` is the most precious version that is owned, otherwise the cheapest to buy.
 */
function base(owner: Subject, { setId, countBy, wishes = [] }: Asked) {
  const byPlace = sql`
    SELECT min(number COLLATE catalog.by_number) FILTER (WHERE listed) AS first, coalesce(sum(copies), 0)::int AS copies, sum(worth) AS worth, min(eur) FILTER (WHERE listed) AS lowest,
           count(DISTINCT rarity_id) FILTER (WHERE listed) > 1 AS rarities, bool_or(wished) AS wished, false AS "otherVersion", array_agg(DISTINCT printing_id) AS cards,
           (array_agg(variant_id ORDER BY copies > 0 DESC, CASE WHEN copies > 0 THEN -eur ELSE eur END NULLS LAST, number COLLATE catalog.by_number, variant_id)
              FILTER (WHERE listed OR copies > 0))[1] AS shown
      FROM versions GROUP BY place HAVING bool_or(listed)`;
  const byVersion = sql`
    SELECT number AS first, copies, worth, eur AS lowest, false AS rarities, wished, copies = 0 AND "placeCopies" > 0 AS "otherVersion", ARRAY[printing_id] AS cards, variant_id AS shown
      FROM (SELECT *, sum(copies) OVER (PARTITION BY place) AS "placeCopies" FROM versions) x WHERE listed`;
  return sql`
    mine AS MATERIALIZED (
      SELECT h.variant_id, h.quantity, pr.eur
        FROM catalog.printing p JOIN catalog.printing_variant v USING (printing_id) JOIN portfolio.holding h USING (variant_id)
        LEFT JOIN LATERAL ${priceOf(owner, sql`h.variant_id`, sql`h.lang_code`, sql`h.condition_code`)} pr ON true
       WHERE p.set_id = ${setId} AND h.user_id = ${owner.userId} AND h.quantity > 0
    ), versions AS MATERIALIZED (
      SELECT v.variant_id, p.printing_id, p.rarity_id, ${placeKey("p", "g")} AS place, p.collector_number AS number, p.retired_on IS NULL AS listed, pr.eur, coalesce(m.copies, 0) AS copies, m.worth,
             ${isWished(countBy, wishes)} AS wished
        FROM catalog.printing p JOIN catalog.game g USING (game_id) JOIN catalog.printing_variant v USING (printing_id)
        LEFT JOIN (SELECT variant_id, sum(quantity)::int AS copies, sum(quantity * eur) AS worth FROM mine GROUP BY variant_id) m USING (variant_id)
        LEFT JOIN LATERAL ${priceOf(owner, sql`v.variant_id`)} pr ON true
       WHERE p.set_id = ${setId}
    ), slots AS MATERIALIZED (${countBy === "place" ? byPlace : byVersion})`;
}

/** The rows of a set in their order: by number, then by rarity, then in the usual order of the versions. `x` is a row of `slots`, and its card is in `p`, `v` and `r`. */
const itsCard = sql`JOIN catalog.printing_variant v ON v.variant_id = x.shown JOIN catalog.printing p USING (printing_id) LEFT JOIN catalog.rarity r USING (rarity_id)`;
const inOrder = sql`x.first COLLATE catalog.by_number, r.sort_order NULLS LAST, ${versionOrder("v")}`;

export async function completionOf(q: Reader, owner: Subject, viewer: Looks, asked: Asked): Promise<z.input<typeof contracts.completion.output>> {
  const { rows: [found] } = await sql<z.input<typeof contracts.completion.output>>`
    WITH ${base(owner, asked)}
    SELECT jsonb_build_object('have', n.have, 'places', ${asked.countBy === "place" ? sql`places.known` : sql`n.versions`} + places.unknown, 'unknown', places.unknown) AS progress,
           (SELECT ${total(viewer, sql`m.quantity`, sql`m.eur`)} FROM mine m) AS value,
           (SELECT ${total(viewer, sql`1`, sql`o.lowest`)} FROM slots o WHERE o.copies = 0) AS cost, n."severalRarities"
      FROM (SELECT count(*)::int AS versions, count(*) FILTER (WHERE copies > 0)::int AS have, coalesce(bool_or(rarities), false) AS "severalRarities" FROM slots) n
     CROSS JOIN catalog.card_set s JOIN catalog.game g USING (game_id) CROSS JOIN LATERAL ${placesIn("s", "g")} places WHERE s.set_id = ${asked.setId}`.execute(q);
  return found!;
}

type Checklist = z.input<typeof contracts.checklist.output>;
type Row = Checklist["items"][number];
/** The conditions of the three lists. Their names are also the ones of the counts. */
const SHOWN = { all: sql`true`, owned: sql`x.copies > 0`, missing: sql`x.copies = 0` };

/** A page of the checklist. The names, the pictures and the hearts are read only for its rows. */
export async function checklistOf(q: Reader, owner: Subject, viewer: Looks, { show, page, ...asked }: Required<Asked> & { show: keyof typeof SHOWN; page: number }): Promise<Checklist> {
  const { rows: [found] } = await sql<{ counts: Checklist["counts"]; items: (Omit<Row, "wishIds"> & { cards: string[] })[] }>`
    WITH ${base(owner, asked)}, page AS (
      SELECT x.*, row_number() OVER (ORDER BY ${inOrder}) AS at FROM slots x ${itsCard} WHERE ${SHOWN[show]} ORDER BY at LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE})
    SELECT (SELECT jsonb_build_object('all', count(*), 'owned', count(*) FILTER (WHERE copies > 0), 'missing', count(*) FILTER (WHERE copies = 0),
                                      'toWish', count(*) FILTER (WHERE copies = 0 AND NOT wished)) FROM slots) AS counts,
           (SELECT coalesce(jsonb_agg(jsonb_build_object(
                     'printing', ${printingBrief(viewer, "p", toGet())}, 'version', ${versionBrief("v")}, 'rarityTells', ${rarityTells("p")}, 'copies', x.copies,
                     'value', ${amount(viewer, sql`x.worth`)}, 'lowest', ${amount(viewer, sql`x.lowest`)}, 'otherVersion', x."otherVersion", 'cards', x.cards::text[]) ORDER BY x.at), '[]')
              FROM page x ${itsCard}) AS items`.execute(q);
  const { counts, items } = found!;
  const total = counts[show];
  return { items: items.map(({ cards, ...row }) => ({ ...row, wishIds: heartsOf(asked, cards, row.version.variantId) })), page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, counts };
}

/** The wishes that a row would fill, by the rule of `isWished`. */
const heartsOf = ({ countBy, wishes }: Required<Asked>, cards: string[], shown: string) =>
  wishes.filter((wish) => cards.includes(wish.printingId) && (countBy === "place" || wish.variantId === null || wish.variantId === shown)).map(({ wishId }) => wishId).slice(0, 999);

/** What is missing, all together, for a text. A set has at most some 5,800 versions. */
export async function missingOf(q: Reader, owner: Subject, viewer: Looks, asked: Asked): Promise<z.input<typeof contracts.missing.output>["cards"]> {
  const { rows } = await sql<z.input<typeof contracts.missing.output>["cards"][number]>`
    WITH ${base(owner, asked)}
    SELECT ${numberOf("p", "s", "g")} AS number, ${cardName(viewer, "c")} AS name, CASE WHEN r.code <> 'unknown' THEN r.name END AS rarity, ${versionBrief("v")} AS version, ${amount(viewer, sql`x.lowest`)} AS lowest
      FROM slots x ${itsCard} JOIN catalog.card c USING (card_id) JOIN catalog.card_set s USING (set_id) JOIN catalog.game g ON g.game_id = p.game_id
     WHERE x.copies = 0 ORDER BY ${inOrder} LIMIT 10000`.execute(q);
  return rows;
}

/** The missing cards that no wish would fill, in their order. Of a place with more rarities it is the card with the cheapest version. By place any version of it will do. */
export async function toWish(q: Reader, owner: Subject, asked: Required<Asked>): Promise<{ printingId: string; variantId: string | null }[]> {
  const { rows } = await sql<{ printingId: string; variantId: string }>`
    WITH ${base(owner, asked)}
    SELECT p.printing_id::text AS "printingId", v.variant_id::text AS "variantId" FROM slots x ${itsCard} WHERE x.copies = 0 AND NOT x.wished ORDER BY ${inOrder}`.execute(q);
  return asked.countBy === "place" ? rows.map(({ printingId }) => ({ printingId, variantId: null })) : rows;
}
