import "server-only";
import * as contracts from "@/contracts/custom-sets.ts";
import { keepSetOrder } from "../collections/kept-order.ts";
import { collectionOf, whatDoesNotFit } from "../collections/limits.ts";
import { logOf, outsideList, takeCopies, type Moves } from "../collections/moves.ts";
import { atOneMoment } from "../collections/one-moment.ts";
import { db, sql } from "../db.ts";
import { hasName } from "../names.ts";
import { defineReading, defineWriting } from "../operation.ts";
import { addMany, removeAdded } from "../wishes/add-and-remove.ts";
import { completing, customSetOf, writeList, writeTexts } from "./card-list.ts";
import { cardsOf, checklistOf, missingCards, toWish } from "./checklist.ts";
import { draftOf } from "./draft.ts";
import { customSetsOf, oneCustomSet } from "./owned.ts";
import { changeBack, creationBack, removalBack, type Changed, type Removed } from "./taken-back.ts";

// ---------- readings ----------

export const list = defineReading(contracts.list, async ({ subject, viewer }, filters) => {
  const { rows: [count] } = await sql<{ all: number }>`SELECT count(*)::int AS "all" FROM portfolio.custom_set WHERE user_id = ${subject.userId}`.execute(db);
  return { customSets: await customSetsOf(subject, viewer, filters), all: count!.all };
});

export const one = defineReading(contracts.one, async ({ subject, viewer, refuse }, { customSetId }) => (await oneCustomSet(subject, viewer, customSetId)) ?? refuse("notFound"));

export const checklist = defineReading(contracts.checklist, ({ subject, viewer, refuse }, input) =>
  atOneMoment(async (trx) => {
    if (!(await customSetOf(trx, subject, input.customSetId))) refuse("notFound");
    return checklistOf(trx, subject, viewer, input);
  }));

export const missing = defineReading(contracts.missing, ({ subject, viewer, refuse }, { customSetId }) =>
  atOneMoment(async (trx) => {
    if (!(await customSetOf(trx, subject, customSetId))) refuse("notFound");
    return { cards: await missingCards(trx, subject, viewer, customSetId) };
  }));

export const draft = defineReading(contracts.draft, ({ subject, viewer, refuse }, { from }) =>
  atOneMoment(async (trx) => (await draftOf(trx, subject, viewer, from)) ?? refuse("notFound")));

// ---------- writings ----------

export const create = defineWriting(
  contracts.create,
  async ({ viewer: { userId }, trx, refuse }, { name, description, cards }) => {
    if (await hasName(trx, "custom_set", userId, name)) refuse("nameTaken");
    const { rows: [made] } = await sql<{ customSetId: string }>`
      INSERT INTO portfolio.custom_set (user_id, name, description) VALUES (${userId}, ${name}, ${description || null}) RETURNING custom_set_id::text AS "customSetId"`.execute(trx);
    if (!(await writeList(trx, userId, made!.customSetId, cards))) refuse("notFound");
    return { data: made!, before: made! };
  },
  {
    undo: (context) => creationBack(context),
    explain: { custom_set_user_id_name_key: ({ refuse }) => refuse("nameTaken"), custom_set_card_printing_id_fkey: ({ refuse }) => refuse("notFound") },
  },
);

export const update = defineWriting(
  contracts.update,
  async ({ viewer, trx, refuse }, { customSetId, name, description, cards, leaving }) => {
    const { userId } = viewer;
    const now = (await customSetOf(trx, viewer, customSetId)) ?? refuse("notFound");
    if (await hasName(trx, "custom_set", userId, name, customSetId)) refuse("nameTaken");
    const texts = { name, description: description || null };
    const sameList = now.cards.join() === cards.join();
    if (sameList && now.name === texts.name && now.description === texts.description) return { data: { copies: 0, collections: 0 }, before: null };

    const moves: Record<string, Moves> = {};
    let copies = 0;
    if (!sameList) {
      const outside = await outsideList(trx, userId, customSetId, cards);
      copies = [...outside.values()].flatMap((records) => [...records.values()]).reduce((sum, n) => sum + n, 0);
      if (copies > 0 && copies !== leaving) refuse("cardsDoNotFit", await whatDoesNotFit(trx, viewer, outside));
      for (const [id, records] of outside) moves[id] = await takeCopies(trx, id, records, await logOf(trx, userId, id, false));
      if (!(await writeList(trx, userId, customSetId, cards))) refuse("notFound");
    }
    await writeTexts(trx, customSetId, texts);
    const before: Changed = { customSetId, name: now.name, description: now.description, cards: sameList ? null : now.cards, moves };
    return { data: { copies, collections: sameList ? 0 : (await completing(trx, viewer, customSetId)).length }, before };
  },
  {
    undo: (context) => changeBack(context),
    explain: { custom_set_user_id_name_key: ({ refuse }) => refuse("nameTaken"), custom_set_card_printing_id_fkey: ({ refuse }) => refuse("notFound") },
  },
);

export const wishMissing = defineWriting(
  contracts.wishMissing,
  async ({ viewer: { userId }, subject, trx, refuse }, { customSetId }) => {
    if (!(await customSetOf(trx, subject, customSetId))) refuse("notFound");
    const cards = toWish(await cardsOf(trx, subject, customSetId));
    if (cards.length === 0) return { data: { added: 0 }, before: null };
    const collections = await completing(trx, subject, customSetId);
    const wished = await addMany(trx, userId, cards.map(({ printingId }) => ({ printingId, variantId: null })), collections.length === 1 ? collections[0]!.collectionId : null);
    return { data: { added: wished.length }, before: { wished } };
  },
  { undo: ({ viewer: { userId }, trx, before: { wished }, refuse }) => removeAdded(trx, userId, wished, refuse) },
);

export const remove = defineWriting(
  contracts.remove,
  async ({ viewer, trx, refuse }, { customSetId }) => {
    const now = (await customSetOf(trx, viewer, customSetId)) ?? refuse("notFound");
    const collections = await completing(trx, viewer, customSetId);
    const moves: Record<string, Moves> = {};
    for (const { collectionId } of collections) {
      const collection = (await collectionOf(trx, viewer, collectionId))!;
      const { game, set, custom } = collection;
      moves[collectionId] = { goal: [{ game, set, custom }, { game, set, custom: null }], pockets: await keepSetOrder(trx, viewer, collection) };
    }
    // The database empties the links and the list
    await sql`DELETE FROM portfolio.custom_set WHERE custom_set_id = ${customSetId}`.execute(trx);
    const before: Removed = { customSetId, ...now, moves };
    return { data: { collections: collections.map(({ name }) => name) }, before };
  },
  { undo: (context) => removalBack(context) },
);
