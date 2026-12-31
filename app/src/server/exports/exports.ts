import "server-only";
import * as contracts from "@/contracts/exports.ts";
import { db, sql } from "../db.ts";
import { defineFile, defineReading } from "../operation.ts";
import type { Viewer } from "../session.ts";
import { cardsFile } from "./cards-file.ts";
import { everythingFile } from "./everything-file.ts";
import { hasNothing } from "./nothing.ts";

export const summary = defineReading(contracts.summary, async ({ subject }) => {
  const { rows: [counts] } = await sql<{ copies: number; kindsOfCopy: number }>`
    SELECT coalesce(sum(quantity), 0)::int AS copies, count(*)::int AS "kindsOfCopy" FROM portfolio.holding WHERE user_id = ${subject.userId} AND quantity > 0`.execute(db);
  return { nothing: await hasNothing(db, subject), ...counts! };
});

const askedBy = ({ today }: Viewer, signal: AbortSignal) => ({ name: `cardcollector-${today}`, day: today, signal });

export const everything = defineFile(contracts.everything, async ({ viewer, subject, refuse, signal }) =>
  (await everythingFile(subject, viewer, askedBy(viewer, signal))) ?? refuse("busy"));

export const cards = defineFile(contracts.cards, async ({ viewer, subject, refuse, signal }) =>
  (await cardsFile(subject, viewer, askedBy(viewer, signal))) ?? refuse("busy"));
