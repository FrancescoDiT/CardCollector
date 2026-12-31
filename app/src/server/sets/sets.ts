import "server-only";
import * as contracts from "@/contracts/sets.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { missing as gone } from "../collections/taken-back.ts";
import { db, sql } from "../db.ts";
import { defineReading, defineWriting } from "../operation.ts";
import { listed } from "../sql/sets.ts";
import { addMany, removeAdded } from "../wishes/add-and-remove.ts";
import { factsOf, isSet } from "./facts.ts";
import { checklistOf, completionOf, missingOf, toWish, wishesIn } from "./one-set.ts";
import { progressRows } from "./progress.ts";
import { wantedReminder, writeReminder, type Reminder } from "./reminder.ts";
import { inScope, isOut, setRows } from "./rows.ts";

// ---------- the list ----------

export const counts = defineReading(contracts.counts, async (_, { game }) => {
  const { rows: [found] } = await sql<{ released: number; coming: number }>`
    SELECT count(*) FILTER (WHERE ${isOut("s")})::int AS released, count(*) FILTER (WHERE NOT ${isOut("s")})::int AS coming
      FROM catalog.card_set s JOIN catalog.game g USING (game_id) WHERE ${inScope(game)} AND ${listed("s")}`.execute(db);
  return found!;
});

const pagesOf = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));

export const list = defineReading(contracts.list, async ({ subject, viewer }, { page, ...which }) => {
  const { rows, total } = await setRows(subject, viewer, which, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  return { items: rows, page, pages: pagesOf(total), total };
});

export const progress = defineReading(contracts.progress, async ({ subject, viewer }, { game, page }) => {
  const { items, total, unpriced } = await progressRows(subject, viewer, game, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  return { items, page, pages: pagesOf(total), total, unpriced };
});

// ---------- the page of an expansion ----------

export const one = defineReading(contracts.one, async ({ subject, viewer, refuse }, { setId }) => (await factsOf(subject, viewer, setId)) ?? refuse("notFound"));

export const completion = defineReading(contracts.completion, async ({ subject, viewer, refuse }, asked) => {
  if (!(await isSet(db, asked.setId))) refuse("notFound");
  return completionOf(db, subject, viewer, asked);
});

export const checklist = defineReading(contracts.checklist, async ({ subject, viewer, refuse }, asked) => {
  if (!(await isSet(db, asked.setId))) refuse("notFound");
  return checklistOf(db, subject, viewer, { ...asked, wishes: await wishesIn(db, subject, asked.setId) });
});

export const missing = defineReading(contracts.missing, async ({ subject, viewer, refuse }, asked) => {
  if (!(await isSet(db, asked.setId))) refuse("notFound");
  return { cards: await missingOf(db, subject, viewer, asked) };
});

export const wishMissing = defineWriting(
  contracts.wishMissing,
  async ({ viewer: { userId }, subject, trx, refuse }, asked) => {
    if (!(await isSet(trx, asked.setId))) refuse("notFound");
    const cards = await toWish(trx, subject, { ...asked, wishes: await wishesIn(trx, subject, asked.setId) });
    const { rows: collections } = await sql<{ id: string }>`
      SELECT collection_id::text AS id FROM portfolio.collection WHERE user_id = ${userId} AND followed_set_id = ${asked.setId} LIMIT 2`.execute(trx);
    const wished = await addMany(trx, userId, cards, collections.length === 1 ? collections[0]!.id : null);
    return { data: { added: wished.length }, before: wished.length > 0 ? { wished } : null };
  },
  { undo: ({ viewer: { userId }, trx, before: { wished }, refuse }) => removeAdded(trx, userId, wished, refuse) },
);

// ---------- the reminder ----------

export const remind = defineWriting(
  contracts.remind,
  async ({ viewer, trx, refuse }, input) => {
    const { rows: [set] } = await sql<{ out: boolean }>`SELECT ${isOut("s")} AS out FROM catalog.card_set s WHERE s.set_id = ${input.setId} AND NOT s.is_digital`.execute(trx);
    if (!set) return refuse("notFound");
    if (input.on && set.out) refuse("alreadyReleased");
    const before: Reminder | null = (await writeReminder(trx, viewer, input)) ? input : null;
    return { data: {}, before };
  },
  {
    undo: async ({ viewer, trx, before: { setId } }) => void (await writeReminder(trx, viewer, await wantedReminder(trx, viewer, setId))),
    explainUndo: { set_reminder_set_id_fkey: ({ refuse }) => refuse("undoRefused", gone) },
  },
);
