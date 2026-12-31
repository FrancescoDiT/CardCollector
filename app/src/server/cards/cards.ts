import "server-only";
import * as contracts from "@/contracts/cards.ts";
import type { Filters } from "@/contracts/cards.ts";
import { inScope, type Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import { freeName, hasName } from "../names.ts";
import { defineReading, defineWriting } from "../operation.ts";
import type { Looks } from "../session.ts";
import type { Subject } from "../subject.ts";
import { binderPages } from "./binder.ts";
import { optionsOf, whyEmpty } from "./choices.ts";
import { ownedCards, ownedIds } from "./owned-cards.ts";
import { passing } from "./passing.ts";
import { savedFilters as savedFiltersOf } from "./saved.ts";
import { stillThere } from "./still-there.ts";

// ---------- the list and its binder ----------

/** The filters that still find what they name, and what the screen says about them. */
async function used(subject: Subject, viewer: Looks, asked: Filters) {
  const { left: [left], names } = await stillThere(subject, viewer, [asked]);
  return { ...left!, names };
}

export const list = defineReading(contracts.list, async ({ subject, viewer }, { filters: asked, page, ...view }) => {
  const { filters, gone, names } = await used(subject, viewer, asked);
  const cards = await ownedCards(subject, viewer, { ...view, filters, page });
  return { ...cards, filters, gone, names, empty: cards.total === 0 ? await whyEmpty(subject, { filters, game: view.game }) : null };
});

export const binder = defineReading(contracts.binder, async ({ subject, viewer }, { filters: asked, from, pages, ...view }) => {
  const { filters, gone, names } = await used(subject, viewer, asked);
  const cards = await binderPages(subject, viewer, { ...view, filters }, { from, pages });
  return { ...cards, filters, gone, names, empty: cards.pockets === 0 ? await whyEmpty(subject, { filters, game: view.game }) : null };
});

export const options = defineReading(contracts.options, async ({ subject, viewer }, { filters: asked, game, groups }) => {
  const { filters } = await used(subject, viewer, asked);
  return optionsOf(subject, viewer, { filters, game }, groups);
});

// ---------- the selection ----------

export const ids = defineReading(contracts.ids, async ({ subject, viewer }, { filters: asked, ...view }) => {
  const { filters } = await used(subject, viewer, asked);
  return ownedIds(subject, viewer, { ...view, filters });
});

/** How many of these rows the filters leave out. */
async function hiddenOf(subject: Subject, holdingIds: readonly string[], filters: Filters, game: Scope) {
  const { from, where } = passing(subject, { filters, inGame: (await inScope(game)).inGame });
  return sql`(SELECT count(*) FROM chosen) - (SELECT count(*) FROM ${from} WHERE s.holding_id = ANY (${holdingIds}::bigint[]) AND ${where})`;
}

export const selection = defineReading(contracts.selection, async ({ subject, viewer }, { holdingIds, filters: asked, game }) => {
  const { filters } = await used(subject, viewer, asked);
  const { rows: [numbers] } = await sql<{ rows: number; copies: number; free: number; hidden: number; places: { placeId: string | null; free: number }[] }>`
    WITH chosen AS MATERIALIZED (
      SELECT quantity, quantity - allocated AS free, place_id FROM portfolio.holding WHERE user_id = ${subject.userId} AND quantity > 0 AND holding_id = ANY (${holdingIds}::bigint[]))
    SELECT count(*)::int AS rows, coalesce(sum(quantity), 0)::int AS copies, coalesce(sum(free), 0)::int AS free, (${await hiddenOf(subject, holdingIds, filters, game)})::int AS hidden,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('placeId', place_id::text, 'free', free) ORDER BY place_id), '[]')
              FROM (SELECT place_id, sum(free) AS free FROM chosen WHERE free > 0 GROUP BY place_id) kept) AS places
      FROM chosen`.execute(db);
  return numbers!;
});

// ---------- the saved filters ----------

export const savedFilters = defineReading(contracts.savedFilters, ({ subject, viewer }, { game }) => savedFiltersOf(subject, viewer, game));

export const saveFilter = defineWriting(contracts.saveFilter, async ({ viewer: { userId }, trx, refuse }, { name, filters }) => {
  const criteria = JSON.stringify(filters);
  // The second press after a lost answer: it is saved already.
  const { rows: [same] } = await sql<{ id: string }>`
    SELECT saved_filter_id AS id FROM portfolio.saved_filter WHERE user_id = ${userId} AND name = ${name} AND criteria = ${criteria}::jsonb`.execute(trx);
  if (same) return { data: { savedFilterId: same.id } };
  if (await hasName(trx, "saved_filter", userId, name)) refuse("nameTaken");
  const { rows: [saved] } = await sql<{ id: string }>`
    INSERT INTO portfolio.saved_filter (user_id, name, criteria) SELECT ${userId}, ${name}, ${criteria}::jsonb
     WHERE (SELECT count(*) FROM portfolio.saved_filter WHERE user_id = ${userId}) < ${contracts.MAX_SAVED} RETURNING saved_filter_id AS id`.execute(trx);
  return saved ? { data: { savedFilterId: saved.id } } : refuse("tooManySaved");
});

export const renameFilter = defineWriting(contracts.renameFilter, async ({ viewer: { userId }, trx, refuse }, { savedFilterId, name }) => {
  const { rows: [mine] } = await sql`SELECT 1 FROM portfolio.saved_filter WHERE user_id = ${userId} AND saved_filter_id = ${savedFilterId}`.execute(trx);
  if (!mine) refuse("notFound");
  if (await hasName(trx, "saved_filter", userId, name, savedFilterId)) refuse("nameTaken");
  await sql`UPDATE portfolio.saved_filter SET name = ${name} WHERE saved_filter_id = ${savedFilterId}`.execute(trx);
  return { data: {} };
});

type Criteria = Record<string, unknown>;
const undoRefused = (reason: "missing" | "superseded") => ({ reason, copies: null, collections: [] });

export const changeFilter = defineWriting(
  contracts.changeFilter,
  async ({ viewer: { userId }, trx, refuse }, { savedFilterId, filters }) => {
    const { rows: [change] } = await sql<{ from: Criteria; to: Criteria; same: boolean }>`
      UPDATE portfolio.saved_filter SET criteria = ${JSON.stringify(filters)}::jsonb WHERE user_id = ${userId} AND saved_filter_id = ${savedFilterId}
      RETURNING OLD.criteria AS "from", NEW.criteria AS "to", OLD.criteria = NEW.criteria AS same`.execute(trx);
    if (!change) return refuse("notFound");
    const { from, to, same } = change;
    return { data: {}, before: same ? null : { savedFilterId, from, to } };
  },
  {
    // Only when the filters are still the ones that this change wrote. The name is not a part of it, so a new one stays.
    undo: async ({ viewer: { userId }, trx, before: { savedFilterId, from, to }, refuse }) => {
      const { rows: [now] } = await sql<{ still: boolean }>`
        SELECT criteria = ${JSON.stringify(to)}::jsonb AS still FROM portfolio.saved_filter WHERE user_id = ${userId} AND saved_filter_id = ${savedFilterId}`.execute(trx);
      if (!now?.still) return refuse("undoRefused", undoRefused(now ? "superseded" : "missing"));
      await sql`UPDATE portfolio.saved_filter SET criteria = ${JSON.stringify(from)}::jsonb WHERE saved_filter_id = ${savedFilterId}`.execute(trx);
    },
  },
);

export const removeFilter = defineWriting(
  contracts.removeFilter,
  async ({ viewer: { userId }, trx, refuse }, { savedFilterId }) => {
    const { rows: [gone] } = await sql<{ row: { name: string } }>`
      DELETE FROM portfolio.saved_filter f WHERE user_id = ${userId} AND saved_filter_id = ${savedFilterId} RETURNING to_jsonb(f) AS row`.execute(trx);
    return gone ? { data: {}, before: { saved: gone.row } } : refuse("notFound");
  },
  {
    // With its number and its moment, so it is in its place among the others again, also when there are already 50.
    undo: async ({ viewer: { userId }, trx, before: { saved }, note }) => {
      const name = await freeName(trx, "saved_filter", userId, saved.name);
      if (name !== saved.name) note({ kind: "renamed", name });
      await sql`
        INSERT INTO portfolio.saved_filter OVERRIDING SYSTEM VALUE
        SELECT * FROM jsonb_populate_record(NULL::portfolio.saved_filter, ${JSON.stringify({ ...saved, name })}::jsonb)`.execute(trx);
    },
  },
);
