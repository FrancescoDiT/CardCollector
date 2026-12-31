// The rows of the card list, also for the other pages that show owned cards (WU-44, steps 3 and 9).
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import * as contracts from "@/contracts/cards.ts";
import type { Direction, Filters, Sort } from "@/contracts/cards.ts";
import { MAX_SELECTED, PAGE_SIZE } from "@/contracts/values.ts";
import { inScope, type Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { lastAdded } from "../sql/added.ts";
import { amount, priceOf, total } from "../sql/price.ts";
import { ofCopy, printingBrief } from "../sql/printing.ts";
import { setWords } from "../sql/search.ts";
import { versionBrief } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { owned, passing } from "./passing.ts";

type Sql = RawBuilder<unknown>;
type OwnedCard = z.input<typeof contracts.OwnedCard>;
export type Summary = z.input<typeof contracts.Summary>;

/** The filters are the ones of `stillThere`. */
export type Asked = {
  filters: Filters;
  game: Scope;
  sort: Sort;
  /** Null is the first direction of that order. */
  direction: Direction | null;
  /** The words can be in the names of the expansion too, for a page without a filter by expansion. */
  withSetNames?: boolean;
};

// ---------- the order ----------

/**
 * What comes after ORDER BY, for rows `c` of the list or pockets of the binder: they have the same columns. What has no price, or no line in
 * `printing_search`, is last in both directions. Equal ones go by name, then by id.
 */
export function orderOf({ sort, direction }: Pick<Asked, "sort" | "direction">): Sql {
  const by = { added: sql`c.added`, value: sql`c.worth`, price: sql`c.eur`, name: sql`c.by_name`, number: sql`c.order_number`, quantity: sql`c.quantity` }[sort];
  const way = (direction ?? contracts.FIRST_DIRECTION[sort]) === "asc" ? sql`ASC` : sql`DESC`;
  return sql`${sort === "number" ? sql`c.released_on DESC NULLS LAST, c.set_id, ` : sql``}${by} ${way} NULLS LAST, c.by_name NULLS LAST, c.id`;
}

/**
 * What passes, with the price of one copy and what the order needs. `quantity` and `worth` are of the whole row, `copies` are the ones that pass.
 * `priced` is false for who needs neither the price nor an order by price.
 */
export async function rowsOf(subject: Subject, { language }: Looks, { filters, game, sort, withSetNames = false }: Asked, priced = true): Promise<Sql> {
  const { inGame } = await inScope(game);
  const { from, where, copies } = passing(subject, { filters, inGame, around: withSetNames ? sql`expansion.words` : undefined });
  const price = priced || sort === "value" || sort === "price";
  return sql`
    SELECT s.holding_id AS id, s.variant_id, s.printing_id, s.lang_code, s.condition_code, s.quantity, s.allocated, ${copies} AS copies, s.set_id, s.order_number,
           ${language === "it" ? sql`s.order_it` : sql`s.order_en`} AS by_name
           ${price ? sql`, price.eur, price.eur * s.quantity AS worth` : sql``} ${sort === "added" ? sql`, last.added` : sql``} ${sort === "number" ? sql`, expansion.released_on` : sql``}
      FROM ${from}
           ${price ? sql`LEFT JOIN LATERAL ${priceOf(subject, sql`s.variant_id`, sql`s.lang_code`, sql`s.condition_code`)} price ON true` : sql``}
           ${sort === "added" ? sql`LEFT JOIN ${lastAdded(subject)} last USING (holding_id)` : sql``}
           ${withSetNames ? sql`JOIN (SELECT e.set_id, e.released_on, catalog.plain(${setWords("e")}) AS words FROM catalog.card_set e OFFSET 0) expansion USING (set_id)`
             : sort === "number" ? sql`JOIN catalog.card_set expansion USING (set_id)` : sql``}
     WHERE ${where}`;
}

// ---------- the rows ----------

/** The totals above the cards, from the rows `c` of `rowsOf`. */
export const summaryOf = (viewer: Looks) => sql<Summary>`jsonb_build_object('cards', count(DISTINCT c.printing_id), 'copies', coalesce(sum(c.copies), 0),
  'owned', coalesce(sum(c.quantity), 0), 'value', ${total(viewer, sql`c.copies`, sql`c.eur`)})`;

/** The shape `OwnedCard` of the contracts, for a row `c`. */
const columns = (viewer: Looks) => sql`
  c.id AS "holdingId", ${printingBrief(viewer, "p", ofCopy(sql`c.lang_code`))} AS printing, ${versionBrief("v")} AS version, c.lang_code AS lang, c.condition_code AS condition,
  c.quantity AS copies, c.quantity - c.allocated AS free, ${amount(viewer, sql`c.eur`)} AS price, ${amount(viewer, sql`c.eur * c.quantity`)} AS value`;
const cards = sql`LEFT JOIN catalog.printing_variant v ON v.variant_id = c.variant_id LEFT JOIN catalog.printing p ON p.printing_id = c.printing_id`;

/** A page of the owned cards that pass, with the totals. They are there also for a page after the last one. */
export async function ownedCards(subject: Subject, viewer: Looks, { page, ...asked }: Asked & { page: number }) {
  const { rows } = await sql<OwnedCard & { summary: Summary; total: number }>`
    WITH passing AS MATERIALIZED (${await rowsOf(subject, viewer, asked)}),
    page AS (SELECT c.*, row_number() OVER (ORDER BY ${orderOf(asked)}) AS at FROM passing c ORDER BY at LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE})
    SELECT t.summary, t.total, ${columns(viewer)}
      FROM (SELECT ${summaryOf(viewer)} AS summary, count(*)::int AS total FROM passing c) t LEFT JOIN page c ON true ${cards} ORDER BY c.at`.execute(db);
  const { summary, total } = rows[0]!;
  const items = rows.flatMap(({ summary: _, total: __, ...card }): OwnedCard[] => (card.holdingId === null ? [] : [card]));
  return { items, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, summary };
}

/** The same rows for cards that were already chosen, in the order received. What the person does not have is left out. */
export async function ownedCardsById(subject: Subject, viewer: Looks, holdingIds: readonly string[]): Promise<OwnedCard[]> {
  if (holdingIds.length === 0) return [];
  const { rows } = await sql<OwnedCard>`
    SELECT ${columns(viewer)}
      FROM (SELECT s.holding_id AS id, s.variant_id, s.printing_id, s.lang_code, s.condition_code, s.quantity, s.allocated, price.eur
              FROM ${owned(subject)} LEFT JOIN LATERAL ${priceOf(subject, sql`s.variant_id`, sql`s.lang_code`, sql`s.condition_code`)} price ON true
             WHERE s.holding_id = ANY (${holdingIds}::bigint[])) c ${cards}
     ORDER BY array_position(${holdingIds}::bigint[], c.id)`.execute(db);
  return rows;
}

/** The ids of what passes, in the order of the list, as many as a selection can have. */
export async function ownedIds(subject: Subject, viewer: Looks, asked: Asked) {
  const { rows } = await sql<{ id: string; total: number }>`
    SELECT c.id, count(*) OVER ()::int AS total FROM (${await rowsOf(subject, viewer, asked, false)}) c ORDER BY ${orderOf(asked)} LIMIT ${MAX_SELECTED}`.execute(db);
  return { holdingIds: rows.map(({ id }) => id), total: rows[0]?.total ?? 0 };
}
