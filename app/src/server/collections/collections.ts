import "server-only";
import type { z } from "zod";
import * as contracts from "@/contracts/collections.ts";
import { db, sql, type Reader } from "../db.ts";
import { hasName } from "../names.ts";
import { defineReading, defineWriting } from "../operation.ts";
import { cardName } from "../sql/name.ts";
import { rarityTells } from "../sql/printing.ts";
import { takes } from "../sql/takes.ts";
import type { Subject } from "../subject.ts";
import * as choose from "./choose.ts";
import { covers, coverWith, oneCollection, poolOf } from "./covers.ts";
import { copiesFor } from "./drawn.ts";
import { backToArrival as arrival, keepSetOrder, keepThisOrder, moveOne } from "./kept-order.ts";
import { collectionOf, goalFor, refusalOf, rowOf, whatDoesNotFit } from "./limits.ts";
import { inside, logOf, putCopies, refusedBy, sameGoal, takeCopies, type Goal, type Left, type Moves, type PocketMove } from "./moves.ts";
import { notEnough } from "./not-enough.ts";
import { offered } from "./offer.ts";
import { atOneMoment } from "./one-moment.ts";
import { binderPages, tableRows } from "./shown.ts";
import { collectionBack, COLUMNS, missing, type Fields, type Kept } from "./taken-back.ts";
import { emptyPlaces, inOrder } from "./view.ts";

// ---------- readings: the list, and what can be chosen ----------

export const list = defineReading(contracts.list, async ({ subject, viewer }, { game }) => ({ collections: await covers(subject, viewer, game), all: await howMany(subject) }));

const howMany = async ({ userId }: Subject) => (await sql<{ all: number }>`SELECT count(*)::int AS "all" FROM portfolio.collection WHERE user_id = ${userId}`.execute(db)).rows[0]!.all;

export const pool = defineReading(contracts.pool, ({ subject, viewer }, { game }) => poolOf(subject, viewer, game));

export const names = defineReading(contracts.names, async ({ subject, viewer }) => ({ collections: await choose.toChoose(subject, viewer) }));

export const takingCard = defineReading(contracts.takingCard, async ({ subject, viewer, refuse }, { printingId }) => {
  const { rows: card } = await sql`SELECT 1 FROM catalog.printing WHERE printing_id = ${printingId}`.execute(db);
  if (card.length === 0) refuse("notFound");
  return { collections: await choose.takingCard(subject, viewer, printingId), all: await howMany(subject) };
});

export const takingCopies = defineReading(contracts.takingCopies, async ({ subject, viewer, refuse }, { holdingIds }) => {
  if (!(await haveAll(db, subject.userId, holdingIds))) refuse("notFound");
  return { collections: await choose.takingCopies(subject, viewer, holdingIds) };
});

/** Whether all these records of `holding` are of the person. */
async function haveAll(q: Reader, userId: string, holdingIds: readonly string[]) {
  const ids = [...new Set(holdingIds)];
  const { rows: [mine] } = await sql<{ rows: number }>`SELECT count(*)::int AS rows FROM portfolio.holding WHERE user_id = ${userId} AND holding_id = ANY (${ids}::bigint[])`.execute(q);
  return mine!.rows === ids.length;
}

export const setsToComplete = defineReading(contracts.setsToComplete, async ({ subject, viewer }, { game, search, page }) => {
  const [customSets, expansions] = await Promise.all([page === 1 ? choose.customSetsToComplete(subject, search) : [], choose.expansionsToComplete(viewer, game, search, page)]);
  return { customSets, expansions };
});

export const preview = defineReading(contracts.preview, async ({ subject, viewer, refuse }, { collectionId, completes }) => {
  const collection = (await collectionOf(db, subject, collectionId)) ?? refuse("notFound");
  return coverWith(subject, viewer, collectionId, (await goalFor(db, subject, completes, collection)) ?? refuse("notFound"));
});

// ---------- readings: one collection ----------

export const one = defineReading(contracts.one, ({ subject, viewer, refuse }, { collectionId, game }) =>
  atOneMoment(async (trx) => oneCollection(trx, subject, viewer, (await collectionOf(trx, subject, collectionId)) ?? refuse("notFound"), game)));

export const binder = defineReading(contracts.binder, ({ subject, viewer, refuse }, { collectionId, ...view }) =>
  atOneMoment(async (trx) => binderPages(trx, subject, viewer, (await collectionOf(trx, subject, collectionId)) ?? refuse("notFound"), view)));

export const copies = defineReading(contracts.copies, ({ subject, viewer, refuse }, { collectionId, ...view }) =>
  atOneMoment(async (trx) => tableRows(trx, subject, viewer, (await collectionOf(trx, subject, collectionId)) ?? refuse("notFound"), view)));

export const kinds = defineReading(contracts.kinds, async ({ subject, refuse }, { collectionId, variantId }) => {
  if (!(await collectionOf(db, subject, collectionId))) refuse("notFound");
  type Kinds = z.input<typeof contracts.kinds.output>;
  const { rows: [found] } = await sql<Kinds>`
    SELECT ${rarityTells("p")} AS "rarityTells",
           (SELECT coalesce(jsonb_agg(jsonb_build_object('holdingId', h.holding_id::text, 'lang', h.lang_code, 'condition', h.condition_code,
                                                         'copies', coalesce(i.quantity, 0), 'free', h.quantity - h.allocated) ORDER BY d.sort_order, h.holding_id), '[]')
              FROM portfolio.holding h JOIN market.card_condition d USING (condition_code)
              LEFT JOIN portfolio.collection_item i ON i.collection_id = ${collectionId} AND i.holding_id = h.holding_id
             WHERE h.user_id = ${subject.userId} AND h.variant_id = v.variant_id AND (i.quantity IS NOT NULL OR h.quantity > h.allocated)) AS kinds
      FROM catalog.printing_variant v JOIN catalog.printing p USING (printing_id) WHERE v.variant_id = ${variantId}`.execute(db);
  return found ?? refuse("notFound");
});

export const offer = defineReading(contracts.offer, ({ subject, viewer, refuse }, { collectionId, order: asked, ...rest }) =>
  atOneMoment(async (trx) => {
    const collection = (await collectionOf(trx, subject, collectionId)) ?? refuse("notFound");
    const order = asked ?? (collection.set || collection.custom ? "number" : "value");
    return { ...(await offered(trx, subject, viewer, collection, { order, ...rest })), order };
  }));

// ---------- writings: the collection ----------

export const create = defineWriting(
  contracts.create,
  async ({ viewer: { userId }, trx, refuse }, { name, description, hue, takes }) => {
    if (await hasName(trx, "collection", userId, name)) refuse("nameTaken");
    const goal = (await goalFor(trx, { userId }, takes)) ?? refuse("notFound");
    const { rows: [made] } = await sql<{ collectionId: string }>`
      INSERT INTO portfolio.collection (user_id, name, description, hue, game_id, followed_set_id, custom_set_id)
      VALUES (${userId}, ${name}, ${description || null}, ${hue}, ${goal.game}, ${goal.set}, ${goal.custom}) RETURNING collection_id::text AS "collectionId"`.execute(trx);
    return { data: made!, before: made! };
  },
  {
    undo: async ({ viewer: { userId }, trx, before: { collectionId }, refuse }) => {
      const { rows: [now] } = await sql<{ name: string; copies: number }>`
        SELECT k.name, (SELECT coalesce(sum(quantity), 0)::int FROM portfolio.collection_item i WHERE i.collection_id = k.collection_id) AS copies
          FROM portfolio.collection k WHERE k.user_id = ${userId} AND k.collection_id = ${collectionId}`.execute(trx);
      if (!now) return refuse("undoRefused", missing);
      if (now.copies > 0) refuse("undoRefused", { reason: "copiesAssigned", copies: now.copies, collections: [{ collectionId, name: now.name }] });
      await sql`DELETE FROM portfolio.collection WHERE collection_id = ${collectionId}`.execute(trx);
    },
    explain: {
      collection_user_id_name_key: ({ refuse }) => refuse("nameTaken"), collection_followed_set_game_fk: ({ refuse }) => refuse("notFound"),
      collection_custom_set_fk: ({ refuse }) => refuse("notFound"),
    },
  },
);

const kept = (collectionId: string, moves: Moves): Kept => ({ collectionId, moves: { [collectionId]: moves } });
const copiesOf = (out: Left[] = []) => out.reduce((sum, { old, from }) => Object.values(from).reduce((a, b) => a + b, sum + old), 0);

export const update = defineWriting(
  contracts.update,
  async ({ viewer, trx, refuse }, { collectionId, name, description, hue, placeId, completes, leaving }) => {
    const { userId } = viewer;
    const collection = (await collectionOf(trx, viewer, collectionId)) ?? refuse("notFound");
    const { rows: [now] } = await sql<{ name: string; description: string | null; hue: number | null; place: string | null }>`
      SELECT name, description, hue, place_id::text AS place FROM portfolio.collection WHERE collection_id = ${collectionId}`.execute(trx);
    if (name !== undefined && (await hasName(trx, "collection", userId, name, collectionId))) refuse("nameTaken");
    const fields: Fields = {
      ...(name !== undefined && name !== now!.name && { name: [now!.name, name] }),
      ...(description !== undefined && description !== (now!.description ?? "") && { description: [now!.description, description || null] }),
      ...(hue !== undefined && hue !== (now!.hue ?? 10) && { hue: [now!.hue, hue] }),
      ...(placeId !== undefined && placeId !== now!.place && { place: [now!.place, placeId] }),
    };

    const limits: Goal = { game: collection.game, set: collection.set, custom: collection.custom };
    const goal = completes === undefined ? limits : ((await goalFor(trx, viewer, completes, limits)) ?? refuse("notFound"));
    let moves: Moves = {};
    if (!sameGoal(limits, goal)) {
      const cards = await inside(trx, collectionId);
      const refused = await refusedBy(trx, goal, cards.map(({ h }) => h));
      const out = new Map(cards.filter(({ h }) => refused.has(h)).map(({ h, n }) => [h, n]));
      const copies = [...out.values()].reduce((sum, n) => sum + n, 0);
      if (copies > 0 && copies !== leaving) refuse("cardsDoNotFit", await whatDoesNotFit(trx, viewer, new Map([[collectionId, out]])));
      if (copies > 0) moves = await takeCopies(trx, collectionId, out, await logOf(trx, userId, collectionId, false));
      if (limits.custom) moves.pockets = [...(moves.pockets ?? []), ...(await keepSetOrder(trx, viewer, collection))];
      moves.goal = [limits, goal];
    }

    const changed = Object.entries(fields) as [keyof Fields, [unknown, unknown]][];
    if (changed.length === 0 && !moves.goal) return { data: { copies: 0 }, before: null };
    // The limits only when they change: for them the database looks at every card
    const columns = [
      ...changed.map(([field, [, value]]) => sql`${sql.ref(COLUMNS[field])} = ${value}`),
      ...(moves.goal ? [sql`game_id = ${goal.game}`, sql`followed_set_id = ${goal.set}`, sql`custom_set_id = ${goal.custom}`] : []),
    ];
    await sql`UPDATE portfolio.collection SET ${sql.join(columns)} WHERE collection_id = ${collectionId}`.execute(trx);
    return { data: { copies: copiesOf(moves.out) }, before: { ...kept(collectionId, moves), ...(changed.length > 0 && { fields }) } };
  },
  {
    undo: (context) => collectionBack(context),
    explain: {
      collection_user_id_name_key: ({ refuse }) => refuse("nameTaken"), collection_followed_set_game_fk: ({ refuse }) => refuse("notFound"),
      collection_custom_set_fk: ({ refuse }) => refuse("notFound"), collection_place_id_user_id_fkey: ({ refuse }) => refuse("notFound"),
    },
  },
);

export const remove = defineWriting(contracts.remove, async ({ viewer: { userId }, trx, refuse }, { collectionId }) => {
  const { rows: [gone] } = await sql<{ copies: number }>`
    SELECT (SELECT coalesce(sum(quantity), 0)::int FROM portfolio.collection_item i WHERE i.collection_id = k.collection_id) AS copies
      FROM portfolio.collection k WHERE k.user_id = ${userId} AND k.collection_id = ${collectionId}`.execute(trx);
  if (!gone) return refuse("notFound");
  await sql`DELETE FROM portfolio.collection WHERE collection_id = ${collectionId}`.execute(trx);
  return { data: gone };
});

// ---------- writings: the copies ----------

export const putIn = defineWriting(
  contracts.putIn,
  async ({ subject, trx, refuse }, { collectionId, cards, counter }) => {
    const collection = (await collectionOf(trx, subject, collectionId)) ?? refuse("notFound");
    const { rows } = await sql<{ h: string; v: string; free: number; fits: boolean }>`
      SELECT h.holding_id::text AS h, h.variant_id::text AS v, h.quantity - h.allocated AS free, ${takes("k", "p")} AS fits
        FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) CROSS JOIN ${rowOf(collection)} k
       WHERE h.user_id = ${subject.userId} AND h.holding_id = ANY (${cards.map(({ holdingId }) => holdingId)}::bigint[])`.execute(trx);
    if (rows.length < cards.length) refuse("notFound");
    // A whole selection can be sent, so what cannot go in stays out
    const asked = new Map<string, number>(cards.map(({ holdingId, quantity }) => [holdingId, quantity]));
    const go = rows.filter(({ fits, free }) => fits && free > 0).map(({ h, v, free }) => ({ h, v, n: Math.min(asked.get(h)!, free) }));
    if (go.length === 0) {
      const accepted = rows.filter(({ fits }) => fits).map(({ h }) => h);
      return accepted.length > 0 ? refuse("notEnoughFree", await notEnough(trx, subject, accepted)) : refuse("cardNotAccepted", refusalOf(collection)!);
    }
    const { moves, fresh } = await putCopies(trx, collectionId, go, { counter });
    const opened = go.filter(({ v }) => fresh.has(v));
    return { data: { copies: go.reduce((sum, { n }) => sum + n, 0), show: (opened.length > 0 ? opened : go).map(({ h }) => h) }, before: kept(collectionId, moves) };
  },
  {
    undo: (context) => collectionBack(context),
    explain: {
      collection_content_ck: async ({ subject, refuse }, { collectionId }) => {
        const now = await collectionOf(db, subject, collectionId);
        const refusal = now && refusalOf(now);
        return refusal ? refuse("cardNotAccepted", refusal) : refuse("notFound");
      },
      holding_allocation_ck: async ({ subject, refuse }, { cards }) => refuse("notEnoughFree", await notEnough(db, subject, cards.map(({ holdingId }) => holdingId))),
    },
  },
);

export const takeOut = defineWriting(
  contracts.takeOut,
  async ({ subject, trx, refuse }, { collectionId, cards }) => {
    if (!(await collectionOf(trx, subject, collectionId)) || !(await haveAll(trx, subject.userId, cards.map(({ holdingId }) => holdingId)))) refuse("notFound");
    const asked = new Map<string, number>(cards.map(({ holdingId, quantity }) => [holdingId, quantity ?? Infinity]));
    const moves = await takeCopies(trx, collectionId, asked, await logOf(trx, subject.userId, collectionId, false));
    return moves.out ? { data: { copies: copiesOf(moves.out) }, before: kept(collectionId, moves) } : refuse("changedMeanwhile");
  },
  { undo: (context) => collectionBack(context) },
);

export const fill = defineWriting(
  contracts.fill,
  async ({ viewer, subject, trx, refuse }, { collectionId, game }) => {
    const collection = (await collectionOf(trx, subject, collectionId)) ?? refuse("notFound");
    const { cards, places } = await inOrder(trx, subject, viewer, collection, { order: "number" });
    const best = await copiesFor(trx, subject, emptyPlaces(places, cards, game));
    const turns = new Map([...best].flatMap(([position, { free }]) => (free ? [[free, position] as const] : [])));
    if (turns.size === 0) return refuse("changedMeanwhile");
    const { moves } = await putCopies(trx, collectionId, [...turns.keys()].map((h) => ({ h, n: 1 })), { turns });
    const { rows: [first] } = await sql<{ name: z.input<typeof contracts.fill.output>["name"] }>`
      SELECT ${cardName(viewer, "c")} AS name
        FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) JOIN catalog.card c USING (card_id)
       WHERE h.holding_id = ${[...turns.keys()][0]}`.execute(trx);
    return { data: { copies: turns.size, name: turns.size === 1 ? first!.name : null }, before: kept(collectionId, moves) };
  },
  {
    undo: (context) => collectionBack(context),
    explain: { collection_content_ck: ({ refuse }) => refuse("changedMeanwhile"), holding_allocation_ck: ({ refuse }) => refuse("changedMeanwhile") },
  },
);

// ---------- writings: the pockets ----------

/** When no card has moved it is not a change. */
const moved = (collectionId: string, pockets: PocketMove[]) => ({ data: {}, before: pockets.some(({ was, now }) => was !== now) ? kept(collectionId, { pockets }) : null });

export const moveCard = defineWriting(
  contracts.moveCard,
  async ({ subject, trx, refuse }, { collectionId, ...move }) => {
    if (!(await collectionOf(trx, subject, collectionId))) refuse("notFound");
    return moved(collectionId, (await moveOne(trx, collectionId, move)) ?? refuse("changedMeanwhile"));
  },
  {
    undo: (context) => collectionBack(context),
    explain: {
      binder_pocket_pkey: ({ refuse }) => refuse("changedMeanwhile"), binder_pocket_version_key: ({ refuse }) => refuse("changedMeanwhile"),
      binder_pocket_content_ck: ({ refuse }) => refuse("changedMeanwhile"),
    },
  },
);

export const keepOrder = defineWriting(
  contracts.keepOrder,
  async ({ viewer, subject, trx, refuse }, { collectionId, order }) =>
    moved(collectionId, await keepThisOrder(trx, viewer, (await collectionOf(trx, subject, collectionId)) ?? refuse("notFound"), order)),
  { undo: (context) => collectionBack(context) },
);

export const backToArrival = defineWriting(
  contracts.backToArrival,
  async ({ subject, trx, refuse }, { collectionId }) => {
    if (!(await collectionOf(trx, subject, collectionId))) refuse("notFound");
    return moved(collectionId, await arrival(trx, collectionId));
  },
  { undo: (context) => collectionBack(context) },
);
