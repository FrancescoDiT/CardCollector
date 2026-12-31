import "server-only";
import * as contracts from "@/contracts/copies.ts";
import { collectionOf, refusalOf } from "../collections/limits.ts";
import { putCopies, takeBack } from "../collections/moves.ts";
import { notEnough } from "../collections/not-enough.ts";
import { missing, notesOf } from "../collections/taken-back.ts";
import { attempt, db, sql } from "../db.ts";
import { fillPictures } from "../images/fill.ts";
import { defineReading, defineWriting } from "../operation.ts";
import { CARD_GONE, putBackWishes, takeWish } from "../wishes/add-and-remove.ts";
import { wishStart } from "../wishes/wish-start.ts";
import { pricesOn } from "./day-prices.ts";
import { formOf } from "./form.ts";
import { historyPage, rowsOfFile } from "./history.ts";
import { bringFileBack, cancelFile, whatStopsCancelling } from "./import.ts";
import { addedSince } from "./just-added.ts";
import { availableOn, shortage, whyNotBack, withoutMovement } from "./shortage.ts";
import { waitingFrom } from "./waiting.ts";

// ---------- the form that adds ----------

export const form = defineReading(contracts.form, async ({ subject, viewer, refuse }, { printingId }) => {
  const card = (await formOf(subject, viewer, printingId)) ?? refuse("notFound");
  return { ...card, start: { lang: viewer.settings.defaultCardLang, condition: viewer.settings.defaultCondition } };
});

export const wishForm = defineReading(contracts.wishForm, async ({ subject, viewer, refuse }, { wishId }) => {
  const { printingId, ...wish } = (await wishStart(subject, viewer, wishId)) ?? refuse("notFound");
  return { ...((await formOf(subject, viewer, printingId)) ?? refuse("notFound")), ...wish };
});

export const dayPrices = defineReading(contracts.dayPrices, async ({ subject, viewer, refuse }, { printingId, day }) => ({
  prices: (await pricesOn(subject, viewer, printingId, day)) ?? refuse("notFound"),
}));

export const add = defineWriting(
  contracts.add,
  async ({ viewer, trx, refuse, after }, { variantId, lang, condition, quantity, kind, day, price, note, collectionId, wishId }) => {
    const { userId } = viewer;
    const wish = wishId ? ((await takeWish(trx, userId, wishId, variantId)) ?? refuse("wishGone")) : undefined;
    if (collectionId && !(await collectionOf(trx, viewer, collectionId))) refuse("notFound");
    const { rows: [holding] } = await sql<{ id: string }>`
      WITH old AS (
        SELECT holding_id FROM portfolio.holding
         WHERE user_id = ${userId} AND variant_id = ${variantId} AND lang_code = ${lang} AND condition_code = ${condition} AND grading_company IS NULL
      ), new AS (
        INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
        SELECT ${userId}, ${variantId}, ${lang}, ${condition} WHERE NOT EXISTS (SELECT 1 FROM old) RETURNING holding_id
      )
      SELECT holding_id::text AS id FROM old UNION ALL SELECT holding_id::text FROM new`.execute(trx);
    const holdingId = holding!.id;
    const { rows: [movement] } = await sql<{ id: string }>`
      INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency, note)
      VALUES (${holdingId}, ${quantity}, ${kind}, coalesce(${day}::date, current_date), ${price?.amount ?? null}, ${price?.currency ?? null}, ${note})
      RETURNING movement_id::text AS id`.execute(trx);
    const movementId = movement!.id;
    const moves = collectionId ? { [collectionId]: (await putCopies(trx, collectionId, [{ h: holdingId, n: quantity }])).moves } : undefined;
    after(async () => fillPictures());
    return { data: { movementId, holdingId, waitingFrom: await waitingFrom(trx, viewer) }, before: { movementId, moves, wish } };
  },
  {
    explain: {
      movement_not_future_ck: ({ refuse }) => refuse("futureDate"),
      holding_variant_id_fkey: ({ refuse }) => refuse("notFound"),
      collection_content_ck: async ({ subject, refuse }, { collectionId }) => {
        const collection = await collectionOf(db, subject, collectionId!);
        const refusal = collection && refusalOf(collection);
        if (refusal) refuse("cardNotAccepted", refusal);
      },
    },
    undo: async ({ viewer, trx, changeId, before: { movementId, moves = {}, wish }, refuse, note }) => {
      const step = (await withoutMovement(trx, viewer, movementId)) ?? refuse("undoRefused", missing);
      for (const collectionId of Object.keys(moves)) {
        if (!(await collectionOf(trx, viewer, collectionId))) continue; // deleted since, so it has already given its copies back
        for (const one of await notesOf(trx, viewer, collectionId, await takeBack(trx, viewer.userId, changeId, collectionId))) note(one);
      }
      const rule = await attempt(trx, () => sql`DELETE FROM portfolio.movement WHERE movement_id = ${movementId}`.execute(trx));
      if (rule) refuse("undoRefused", await whyNotBack(trx, viewer, rule, step));
      if (wish) await putBackWishes(trx, viewer.userId, [wish], note);
    },
    explainUndo: CARD_GONE,
  },
);

export const justAdded = defineReading(contracts.justAdded, async ({ subject, viewer, refuse }, { since }) => (await addedSince(subject, viewer, since)) ?? refuse("notFound"));

// ---------- the window that removes ----------

export const available = defineReading(contracts.available, async ({ subject, refuse }, { holdingId, day }) => {
  const { free, available } = (await availableOn(db, subject, holdingId, day)) ?? refuse("notFound");
  return { free, available };
});

export const remove = defineWriting(
  contracts.remove,
  async ({ viewer, trx, refuse }, { holdingId, quantity, kind, day }) => {
    const { rows: [movement] } = await sql<{ id: string }>`
      INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on)
      SELECT holding_id, ${-quantity}, ${kind}, coalesce(${day}::date, current_date) FROM portfolio.holding WHERE holding_id = ${holdingId} AND user_id = ${viewer.userId}
      RETURNING movement_id::text AS id`.execute(trx);
    const movementId = (movement ?? refuse("notFound")).id;
    return { data: { movementId, waitingFrom: await waitingFrom(trx, viewer) }, before: { movementId } };
  },
  {
    explain: {
      movement_not_future_ck: ({ refuse }) => refuse("futureDate"),
      movement_balance_ck: async ({ subject, refuse }, { holdingId, day: asked }) => {
        const { day, available } = (await availableOn(db, subject, holdingId, asked))!;
        refuse("notEnoughOnDay", { day, available });
      },
      holding_allocation_ck: async ({ subject, refuse }, { holdingId }) => refuse("notEnoughFree", await notEnough(db, subject, [holdingId])),
    },
    undo: async ({ trx, before: { movementId }, refuse }) => {
      const { numAffectedRows } = await sql`DELETE FROM portfolio.movement WHERE movement_id = ${movementId}`.execute(trx);
      if (!numAffectedRows) refuse("undoRefused", missing);
    },
  },
);

// ---------- the history ----------

export const history = defineReading(contracts.history, ({ subject, viewer }, input) => historyPage(subject, viewer, input));

export const importRows = defineReading(contracts.importRows, async ({ subject, viewer, refuse }, input) => (await rowsOfFile(subject, viewer, input)) ?? refuse("notFound"));

/** A row of `portfolio.movement`, made by `to_jsonb`. */
type MovementRow = { holding_id: number; occurred_on: string; delta: number } & Record<string, unknown>;

export const cancelMovement = defineWriting(
  contracts.cancelMovement,
  async ({ viewer, trx, refuse }, { movementId }) => {
    const { rows: [gone] } = await sql<{ row: MovementRow }>`
      DELETE FROM portfolio.movement m USING portfolio.holding h
       WHERE m.movement_id = ${movementId} AND h.holding_id = m.holding_id AND h.user_id = ${viewer.userId} RETURNING to_jsonb(m) AS row`.execute(trx);
    const before = gone ?? refuse("notFound");
    return { data: { waitingFrom: await waitingFrom(trx, viewer) }, before };
  },
  {
    explain: {
      movement_balance_ck: async ({ subject, refuse }, { movementId }) => {
        const step = (await withoutMovement(db, subject, movementId)) ?? refuse("notFound");
        const { firstDay } = await shortage(db, step);
        if (firstDay) refuse("leftLater", { day: firstDay });
      },
      holding_allocation_ck: async ({ subject, refuse }, { movementId }) => {
        const step = (await withoutMovement(db, subject, movementId)) ?? refuse("notFound");
        const { collections } = await notEnough(db, subject, [step.holdingId]);
        refuse("copiesAssigned", { copies: (await shortage(db, step)).assigned, collections });
      },
    },
    undo: async ({ viewer, trx, before: { row }, refuse }) => {
      const rule = await attempt(trx, () =>
        sql`INSERT INTO portfolio.movement OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_record(NULL::portfolio.movement, ${JSON.stringify(row)}::jsonb)`.execute(trx));
      if (rule) refuse("undoRefused", await whyNotBack(trx, viewer, rule, { holdingId: String(row.holding_id), day: row.occurred_on, copies: row.delta }));
    },
  },
);

export const cancelImport = defineWriting(
  contracts.cancelImport,
  async ({ viewer, trx, refuse }, { importId }) => {
    const { copies, kept } = (await cancelFile(trx, viewer, importId)) ?? refuse("notFound");
    return { data: { copies, waitingFrom: await waitingFrom(trx, viewer) }, before: kept };
  },
  {
    explain: {
      movement_balance_ck: async ({ subject, viewer, refuse }, { importId }) => refuse("importInUse", await whatStopsCancelling(subject, viewer, importId)),
      holding_allocation_ck: async ({ subject, viewer, refuse }, { importId }) => refuse("importInUse", await whatStopsCancelling(subject, viewer, importId)),
    },
    undo: ({ trx, before }) => bringFileBack(trx, before),
    // An import of the catalogue has joined two cards since, and with them their kinds of copy
    explainUndo: { movement_holding_id_fkey: ({ refuse }) => refuse("undoRefused", missing) },
  },
);
