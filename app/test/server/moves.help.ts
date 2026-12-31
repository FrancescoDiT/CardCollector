// The operations on the collections and on the custom sets of a person as the stories of `moves.ts` say them, and a person to do them on, with a text that says what a
// collection has.
import type { z } from "zod";
import type { SetChoice } from "@/contracts/collections.ts";
import * as collections from "@/server/collections/collections.ts";
import type { Goal } from "@/server/collections/moves.ts";
import * as copies from "@/server/copies/copies.ts";
import { writeList } from "@/server/custom-sets/card-list.ts";
import * as customSets from "@/server/custom-sets/custom-sets.ts";
import { db, sql } from "@/server/db.ts";
import { defineUndo } from "@/server/operation.ts";
import * as places from "@/server/places/places.ts";
import type { Viewer } from "@/server/session.ts";
import { givePockets } from "@/server/sql/pockets.ts";
import { call } from "./help.ts";

// ---------- the operations ----------

type Copies = { h: string; n: number }[];
/** Without `n` all the copies leave. */
export const takeOut = (who: Viewer, collectionId: string, cards: { h: string; n?: number }[]) =>
  collections.takeOut(who, call({ collectionId, cards: cards.map(({ h, n }) => ({ holdingId: h, quantity: n ?? null })) }));
export const putIn = (who: Viewer, collectionId: string, cards: Copies, counter = false) =>
  collections.putIn(who, call({ collectionId, cards: cards.map(({ h, n }) => ({ holdingId: h, quantity: n })), counter }));

/** A card goes to another pocket, by its number from 1. The one that is there takes its place. */
export async function moveCard(who: Viewer, collectionId: string, card: string, to: number) {
  const { rows } = await sql<{ v: string; at: number }>`SELECT variant_id::text AS v, (page - 1) * 9 + pocket AS at FROM portfolio.binder_pocket WHERE collection_id = ${collectionId}`.execute(db);
  const pocket = (at: number) => ({ page: Math.ceil(at / 9), pocket: ((at - 1) % 9) + 1 });
  const from = rows.find(({ v }) => v === card)!.at;
  return collections.moveCard(who, call({ collectionId, card, from: pocket(from), to: pocket(to), other: rows.find(({ at }) => at === to)?.v ?? null }));
}

/** Another set to complete, or none. Who is asked says yes. */
export async function choose(who: Viewer, collectionId: string, completes: z.input<typeof SetChoice> | null) {
  const answer = await collections.update(who, call({ collectionId, completes }));
  if (answer.ok || answer.error.code !== "cardsDoNotFit") return answer;
  return collections.update(who, call({ collectionId, completes, leaving: (answer.error.details as { copies: number }).copies }));
}

/** Another list, with the name and the description that the set has when no other one is given. Who is asked says yes. */
export async function newList(who: Viewer, customSetId: string, cards: string[], texts: { name?: string; description?: string } = {}) {
  const { rows: [now] } = await sql<{ name: string; description: string }>`
    SELECT name, coalesce(description, '') AS description FROM portfolio.custom_set WHERE custom_set_id = ${customSetId}`.execute(db);
  const input = { customSetId, ...now!, ...texts, cards };
  const answer = await customSets.update(who, call(input));
  if (answer.ok || answer.error.code !== "cardsDoNotFit") return answer;
  return customSets.update(who, call({ ...input, leaving: (answer.error.details as { copies: number }).copies }));
}

export const undo = defineUndo([...Object.values(collections), ...Object.values(copies), ...Object.values(customSets), ...Object.values(places)]);

// ---------- a person ----------

/** A version `v` of the printing `p`. */
export type Version = { v: string; p: string; set: string; game: string };
/** The first versions of two expansions of Magic and of one of Pokémon, `cards` for each, and with `both` two versions of a card when there are. */
export async function versions(cards: number, both = false): Promise<[Version[], Version[], Version[]]> {
  const { rows } = await sql<Version & { expansion: number }>`
    SELECT x.variant_id::text AS v, p.printing_id::text AS p, s.set_id::text AS set, s.game_id::text AS game, s.expansion
      FROM (SELECT set_id, game_id, (row_number() OVER (ORDER BY g.code, set_id))::int - 1 AS expansion
              FROM (SELECT *, row_number() OVER (PARTITION BY game_id ORDER BY set_id) AS n FROM catalog.card_set) c JOIN catalog.game g USING (game_id)
             WHERE (g.code, c.n) IN (('magic', 1), ('magic', 2), ('pokemon', 1))) s
     CROSS JOIN LATERAL (SELECT printing_id, collector_number FROM catalog.printing WHERE set_id = s.set_id ORDER BY collector_number COLLATE catalog.by_number, printing_id LIMIT ${cards}) p
     CROSS JOIN LATERAL (SELECT variant_id FROM catalog.printing_variant WHERE printing_id = p.printing_id ORDER BY variant_id LIMIT ${both ? 2 : 1}) x
     ORDER BY s.expansion, p.collector_number COLLATE catalog.by_number, x.variant_id`.execute(db);
  const of = (n: number) => rows.filter(({ expansion }) => expansion === n);
  return [of(0), of(1), of(2)];
}

export const NO_LIMITS: Goal = { game: null, set: null, custom: null };
/** A collection made before every change, with its copies in the order in which they came in, ten minutes one from the other, and with their pockets when they are given. */
export async function collection({ userId }: Viewer, name: string, goal: Goal, cards: { h: string; v: string; n: number; pocket?: number }[]): Promise<string> {
  return db.transaction().execute(async (trx) => {
    const { rows: [k] } = await sql<{ id: string }>`INSERT INTO portfolio.collection (user_id, name, game_id, followed_set_id, custom_set_id)
      VALUES (${userId}, ${name}, ${goal.game}, ${goal.set}, ${goal.custom}) RETURNING collection_id::text AS id`.execute(trx);
    for (const [i, { h, n }] of cards.entries())
      await sql`INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity, added_at) VALUES (${k!.id}, ${h}, ${n}, now() - ${600 - i * 10} * interval '1 minute')`.execute(trx);
    for (const [v, pocket] of new Map(cards.flatMap(({ v, pocket }) => (pocket ? [[v, pocket] as const] : []))))
      await sql`INSERT INTO portfolio.binder_pocket (collection_id, page, pocket, variant_id) VALUES (${k!.id}, ${Math.ceil(pocket / 9)}, ${((pocket - 1) % 9) + 1}, ${v})`.execute(trx);
    await givePockets(trx, k!.id);
    return k!.id;
  });
}
export async function customSet({ userId }: Viewer, name: string, cards: Version[]): Promise<string> {
  return db.transaction().execute(async (trx) => {
    const { rows: [s] } = await sql<{ id: string }>`INSERT INTO portfolio.custom_set (user_id, name) VALUES (${userId}, ${name}) RETURNING custom_set_id::text AS id`.execute(trx);
    await writeList(trx, userId, s!.id, [...new Set(cards.map(({ p }) => p))]);
    return s!.id;
  });
}

/** What the changes can move, row by row, with the exact moments. */
export async function photo({ userId }: Viewer): Promise<Record<"limits" | "copies" | "pockets" | "lists" | "sets" | "fields" | "places" | "spots", Record<string, string>>> {
  const { rows: [all] } = await sql<Awaited<ReturnType<typeof photo>>>`SELECT
    (SELECT coalesce(jsonb_object_agg(collection_id, concat_ws(' ', 'game', game_id, 'set', followed_set_id, 'custom', custom_set_id)), '{}') FROM portfolio.collection WHERE user_id = ${userId}) AS limits,
    (SELECT coalesce(jsonb_object_agg(collection_id || '/' || holding_id, i.quantity || ' since ' || added_at), '{}') FROM portfolio.collection_item i JOIN portfolio.collection k USING (collection_id) WHERE k.user_id = ${userId}) AS copies,
    (SELECT coalesce(jsonb_object_agg(collection_id || '/' || variant_id, (page - 1) * 9 + pocket), '{}') FROM portfolio.binder_pocket JOIN portfolio.collection k USING (collection_id) WHERE k.user_id = ${userId}) AS pockets,
    (SELECT coalesce(jsonb_object_agg(custom_set_id || '/' || printing_id, position), '{}') FROM portfolio.custom_set_card JOIN portfolio.custom_set s USING (custom_set_id) WHERE s.user_id = ${userId}) AS lists,
    (SELECT coalesce(jsonb_object_agg(custom_set_id, concat_ws(' ', name, 'described as', description, 'since', created_at)), '{}') FROM portfolio.custom_set WHERE user_id = ${userId}) AS sets,
    (SELECT coalesce(jsonb_object_agg(place_id, concat_ws(' ', kind, name)), '{}') FROM portfolio.place WHERE user_id = ${userId}) AS places,
    (SELECT coalesce(jsonb_object_agg(holding_id, concat_ws(' ', place_id, 'with the note', place_note)), '{}') FROM portfolio.holding WHERE user_id = ${userId} AND place_id IS NOT NULL) AS spots,
    (SELECT coalesce(jsonb_object_agg(collection_id || '/' || f.name, f.value), '{}') FROM portfolio.collection k, LATERAL (VALUES ('name', k.name), ('hue', k.hue::text), ('description', k.description), ('place', k.place_id::text)) f (name, value)
      WHERE k.user_id = ${userId} AND f.value IS NOT NULL) AS fields`.execute(db);
  return all!;
}

/** The same for what the purchases, the sales and the cancellations change: the movements, and how many copies there are of each kind. */
export async function binder({ userId }: Viewer): Promise<Record<"movements" | "owned", Record<string, string>>> {
  const { rows: [all] } = await sql<Awaited<ReturnType<typeof binder>>>`SELECT
    (SELECT coalesce(jsonb_object_agg(movement_id, to_jsonb(m)::text), '{}') FROM portfolio.movement m JOIN portfolio.holding USING (holding_id) WHERE user_id = ${userId}) AS movements,
    (SELECT coalesce(jsonb_object_agg(holding_id, quantity), '{}') FROM portfolio.holding WHERE user_id = ${userId} AND quantity > 0) AS owned`.execute(db);
  return all!;
}
