// What a deleted account left, a page at a time (WU-53, step 5). The domains of each thing say what it is and what it is worth, so the panel shows the same as the normal pages.
// Here is only what the panel adds: which rows are on the page, and the few words that the other pages do not have.
import "server-only";
import type { RawBuilder } from "kysely";
import type { z } from "zod";
import { Filters } from "@/contracts/cards.ts";
import type * as contracts from "@/contracts/deleted-users.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { ownedCards } from "../cards/owned-cards.ts";
import { covers } from "../collections/covers.ts";
import { movementsOf, newestFirst } from "../copies/movements.ts";
import { customSetsOf } from "../custom-sets/owned.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { rarityTells } from "../sql/printing.ts";
import type { Subject } from "../subject.ts";

type Cards = z.input<typeof contracts.cards.output>;
type Collections = z.input<typeof contracts.collections.output>;
type CustomSets = z.input<typeof contracts.customSets.output>;
type Movements = z.input<typeof contracts.movements.output>;

type Sql = RawBuilder<unknown>;

/** A page of the rows `m` of a query, which have an `id`. The total is there also for a page after the last one. */
async function pageOf<Row extends { id: string }>(query: RawBuilder<Row>, order: Sql, page: number) {
  const { rows } = await sql<(Row | { id: null }) & { total: number }>`
    WITH mine AS MATERIALIZED (${query})
    SELECT t.total, m.* FROM (SELECT count(*)::int AS total FROM mine) t
      LEFT JOIN (SELECT * FROM mine m ORDER BY ${order} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}) m ON true ORDER BY ${order}`.execute(db);
  const { total } = rows[0]!;
  return { rows: rows.filter((row): row is Row & { total: number } => row.id !== null), about: { page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total } };
}

/** The words find also the names of the expansions, because there is no filter for them here. */
export async function cardsPage(owner: Subject, viewer: Looks, { search, page }: { search: string; page: number }): Promise<Cards> {
  const { items, pages, total } = await ownedCards(owner, viewer, { filters: Filters.parse({ query: search }), game: null, sort: "value", direction: null, withSetNames: search !== "", page });
  const { rows } = await sql<Pick<Cards["items"][number], "holdingId" | "rarityTells" | "collections" | "photos">>`
    SELECT h.holding_id::text AS "holdingId", ${rarityTells("p")} AS "rarityTells",
           ARRAY(SELECT k.name FROM portfolio.collection_item i JOIN portfolio.collection k USING (collection_id) WHERE i.holding_id = h.holding_id ORDER BY lower(k.name), k.collection_id) AS collections,
           ARRAY(SELECT f.photo_id::text FROM portfolio.holding_photo f WHERE f.holding_id = h.holding_id ORDER BY f.added_at, f.photo_id) AS photos
      FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
     WHERE h.user_id = ${owner.userId} AND h.holding_id = ANY (${items.map(({ holdingId }) => holdingId)}::bigint[])`.execute(db);
  const rest = new Map(rows.map((row) => [row.holdingId, row]));
  return {
    items: items.flatMap(({ free: _, price: __, ...card }) => {
      const more = rest.get(card.holdingId);
      return more ? [{ ...card, ...more }] : []; // without a row when the account was given back a moment ago, and the card is gone
    }),
    page, pages, total,
  };
}

const inOrderMade = sql`m.created_at, m.id::bigint`;
type Made = { id: string; description: string; created_at: Date };

export async function collectionsPage(owner: Subject, viewer: Looks, page: number): Promise<Collections> {
  const { rows, about } = await pageOf(sql<Made>`
    SELECT collection_id::text AS id, coalesce(description, '') AS description, created_at FROM portfolio.collection WHERE user_id = ${owner.userId}`, inOrderMade, page);
  const made = new Map(rows.map((row) => [row.id, row]));
  const items = (await covers(owner, viewer, null, [...made.keys()])).map(({ collectionId, name, hue, takes, copies, value }) => {
    const { description, created_at } = made.get(collectionId)!;
    return { collectionId, name, hue, takes, copies, value, description, createdAt: created_at.toISOString() };
  });
  return { items, ...about };
}

export async function customSetsPage(owner: Subject, viewer: Looks, page: number): Promise<CustomSets> {
  const { rows, about } = await pageOf(sql<Made>`
    SELECT custom_set_id::text AS id, coalesce(description, '') AS description, created_at FROM portfolio.custom_set WHERE user_id = ${owner.userId}`, inOrderMade, page);
  const made = new Map(rows.map((row) => [row.id, row]));
  const items = (await customSetsOf(owner, viewer, { game: null, search: "", ownedOnly: false }, [...made.keys()])).map(({ top: _, ...customSet }) => {
    const { description, created_at } = made.get(customSet.customSetId)!;
    return { ...customSet, description, createdAt: created_at.toISOString() };
  });
  return { items, ...about };
}

/** Each row of a file is a line of its own, and the kinds of copy that are gone are there too. */
export async function movementsPage(owner: Subject, viewer: Looks, page: number): Promise<Movements> {
  const { rows, about } = await pageOf(sql<{ id: string }>`
    SELECT m.movement_id::text AS id, m.movement_id, m.occurred_on, m.created_at FROM portfolio.movement m JOIN portfolio.holding h USING (holding_id) WHERE h.user_id = ${owner.userId}`, newestFirst, page);
  const items = (await movementsOf(owner, viewer, rows.map(({ id }) => id))).map(({ movementId, day, kind, change, copy, price }) => ({
    movementId, day, kind, change, card: copy.printing.name, price: price && { typed: price.typed, amount: price.amount },
  }));
  return { items, ...about };
}
