import "server-only";
import type { z } from "zod";
import * as contracts from "@/contracts/places.ts";
import { db, sql, type Trx } from "../db.ts";
import { freeName, hasName } from "../names.ts";
import { defineReading, defineWriting } from "../operation.ts";

type Place = z.input<typeof contracts.Place>;

export const list = defineReading(contracts.list, async ({ subject: { userId } }) => {
  // The free copies follow the card, the others follow their collection. The row without a place has the copies that are nowhere.
  const { rows } = await sql<Omit<Place, "placeId"> & { placeId: string | null }>`
    WITH kept AS (
      SELECT place_id, sum(quantity - allocated) AS free, 0::bigint AS inside FROM portfolio.holding WHERE user_id = ${userId} GROUP BY place_id
      UNION ALL
      SELECT k.place_id, 0, sum(i.quantity) FROM portfolio.collection k JOIN portfolio.collection_item i USING (collection_id)
       WHERE k.user_id = ${userId} GROUP BY k.place_id
    )
    SELECT l.place_id AS "placeId", l.name, l.kind, coalesce(sum(c.free + c.inside), 0)::int AS copies, coalesce(sum(c.free), 0)::int AS "freeCopies",
           (SELECT coalesce(jsonb_agg(jsonb_build_object('collectionId', k.collection_id::text, 'name', k.name) ORDER BY lower(k.name), k.collection_id), '[]')
              FROM portfolio.collection k WHERE k.user_id = ${userId} AND k.place_id = l.place_id) AS collections
      FROM (SELECT place_id, name, kind FROM portfolio.place WHERE user_id = ${userId}) l
      FULL JOIN kept c ON c.place_id = l.place_id
     GROUP BY l.place_id, l.name, l.kind
     ORDER BY lower(l.name), l.place_id`.execute(db);
  return {
    places: rows.filter((row): row is Place => row.placeId !== null),
    withoutPlace: rows.find((row) => row.placeId === null)?.copies ?? 0,
  };
});

// ---------- what a change keeps ----------

/** Where the free copies of a card were and where they went. Every change that moves them keeps this shape in `before.spots`, because an undo reads the other changes too. */
type Spot = { h: string; from: string | null; fromNote: string | null; to: string | null; toNote: string | null };

/** The old and the new value, only of what a change of the place has changed. */
type Fields = { name?: [string, string]; kind?: [Place["kind"], Place["kind"]] };

const undoRefused = (reason: "missing") => ({ reason, copies: null, collections: [] });

/**
 * Puts cards back after an undo, by reading all the changes that name them. A card goes where the last `putAway` that still counts has put it,
 * otherwise where it was before the first change. A place that does not exist is no place, so a removal needs no line of its own.
 * A card that is not where the changes say was moved by something else, and stays.
 * `again` is a place that has just come back: it takes also the cards of what was undone while it was away.
 */
async function backToPlace(trx: Trx, userId: string, changeId: string, again: string | null = null) {
  await sql`
    WITH log AS (
      SELECT o.h AS holding_id, c.made_at, c.change_id = ${changeId} AS this, c.undone_at IS NULL AS counts, c.operation = ${contracts.putAway.name} AS puts,
             o."from", o."fromNote", o."to", o."toNote"
        FROM portfolio.change c, jsonb_to_recordset(c.before -> 'spots') AS o (h bigint, "from" bigint, "fromNote" text, "to" bigint, "toNote" text)
       WHERE c.user_id = ${userId} AND c.before ? 'spots'
    ), first AS (
      SELECT DISTINCT ON (holding_id) holding_id, "from" AS place_id, "fromNote" AS note FROM log
       WHERE holding_id IN (SELECT holding_id FROM log WHERE this OR ${again}::bigint IN ("from", "to"))
       ORDER BY holding_id, made_at
    ), last AS (
      SELECT DISTINCT ON (holding_id) holding_id, "to" AS place_id, "toNote" AS note FROM log WHERE puts AND counts ORDER BY holding_id, made_at DESC
    ), now AS ( -- the same before this undo
      SELECT DISTINCT ON (holding_id) holding_id, "to" AS place_id, "toNote" AS note FROM log WHERE puts AND (counts OR this) ORDER BY holding_id, made_at DESC
    ), move AS (
      SELECT holding_id, was.place_id AS was, CASE WHEN was.place_id IS NOT NULL THEN CASE WHEN now IS NULL THEN first.note ELSE now.note END END AS was_note,
             goes.place_id AS goes, CASE WHEN goes.place_id IS NOT NULL THEN CASE WHEN last IS NULL THEN first.note ELSE last.note END END AS goes_note
        FROM first LEFT JOIN last USING (holding_id) LEFT JOIN now USING (holding_id)
        LEFT JOIN portfolio.place was ON was.user_id = ${userId} AND was.place_id = CASE WHEN now IS NULL THEN first.place_id ELSE now.place_id END
                                     AND was.place_id IS DISTINCT FROM ${again}::bigint
        LEFT JOIN portfolio.place goes ON goes.user_id = ${userId} AND goes.place_id = CASE WHEN last IS NULL THEN first.place_id ELSE last.place_id END
    )
    UPDATE portfolio.holding h SET place_id = move.goes, place_note = move.goes_note
      FROM move
     WHERE h.user_id = ${userId} AND h.holding_id = move.holding_id
       AND (h.place_id, h.place_note) IS NOT DISTINCT FROM (move.was, move.was_note)
       AND (h.place_id, h.place_note) IS DISTINCT FROM (move.goes, move.goes_note)`.execute(trx);
}

/** The same for the collections of a place that has just come back. Their place is a field like the name, and WU-47 keeps it in `before.fields.place`, with the collection in `before.moves`. */
async function collectionsBackToPlace(trx: Trx, userId: string, placeId: string) {
  await sql`
    WITH log AS (
      SELECT m.id::bigint AS collection_id, c.made_at, c.undone_at IS NULL AND c.operation <> ${contracts.remove.name} AS counts,
             (c.before #>> '{fields,place,0}')::bigint AS "from", (c.before #>> '{fields,place,1}')::bigint AS "to"
        FROM portfolio.change c, jsonb_object_keys(c.before -> 'moves') AS m (id)
       WHERE c.user_id = ${userId} AND c.before -> 'fields' ? 'place'
    ), goes AS (
      SELECT DISTINCT ON (collection_id) collection_id, CASE WHEN counts THEN "to" ELSE first_value("from") OVER (PARTITION BY collection_id ORDER BY made_at) END AS place_id
        FROM log WHERE collection_id IN (SELECT collection_id FROM log WHERE ${placeId}::bigint IN ("from", "to"))
       ORDER BY collection_id, counts DESC, made_at DESC
    )
    UPDATE portfolio.collection k SET place_id = (SELECT place_id FROM portfolio.place l WHERE l.user_id = ${userId} AND l.place_id = goes.place_id)
      FROM goes
     WHERE k.user_id = ${userId} AND k.collection_id = goes.collection_id`.execute(trx);
}

// ---------- changes ----------

export const create = defineWriting(
  contracts.create,
  async ({ viewer: { userId }, trx, refuse }, { name, kind }) => {
    if (await hasName(trx, "place", userId, name)) refuse("nameTaken");
    const { place_id: placeId } = await trx
      .insertInto("portfolio.place")
      .values({ user_id: userId, name, kind })
      .returning("place_id")
      .executeTakeFirstOrThrow();
    return { data: { place: { placeId, name, kind, copies: 0, freeCopies: 0, collections: [] } }, before: { placeId } };
  },
  {
    // What was put there since has no place. The note goes first, because the database empties only the place.
    undo: async ({ viewer: { userId }, trx, before: { placeId }, refuse }) => {
      await sql`UPDATE portfolio.holding SET place_note = NULL WHERE user_id = ${userId} AND place_id = ${placeId}`.execute(trx);
      const { numAffectedRows } = await sql`DELETE FROM portfolio.place WHERE user_id = ${userId} AND place_id = ${placeId}`.execute(trx);
      if (!numAffectedRows) refuse("undoRefused", undoRefused("missing"));
    },
  },
);

const readPlace = async (trx: Trx, userId: string, placeId: string) =>
  (await sql<Pick<Place, "name" | "kind">>`SELECT name, kind FROM portfolio.place WHERE user_id = ${userId} AND place_id = ${placeId}`.execute(trx)).rows[0];
const writePlace = (trx: Trx, placeId: string, { name, kind }: Pick<Place, "name" | "kind">) =>
  trx.updateTable("portfolio.place").set({ name, kind }).where("place_id", "=", placeId).execute();

export const update = defineWriting(
  contracts.update,
  async ({ viewer: { userId }, trx, refuse }, { placeId, name, kind }) => {
    const now = await readPlace(trx, userId, placeId);
    if (!now) return refuse("notFound");
    if (await hasName(trx, "place", userId, name, placeId)) refuse("nameTaken");
    const fields: Fields = { ...(now.name !== name && { name: [now.name, name] }), ...(now.kind !== kind && { kind: [now.kind, kind] }) };
    if (Object.keys(fields).length === 0) return { data: {}, before: null };
    await writePlace(trx, placeId, { name, kind });
    return { data: {}, before: { placeId, fields } };
  },
  {
    // Name and kind go back each on its own, also when the same place was changed again later.
    undo: async ({ viewer: { userId }, trx, before: { placeId }, refuse, note }) => {
      const now = await readPlace(trx, userId, placeId);
      if (!now) return refuse("undoRefused", undoRefused("missing"));
      const { rows: log } = await sql<{ fields: Fields; counts: boolean }>`
        SELECT before -> 'fields' AS fields, undone_at IS NULL AS counts FROM portfolio.change
         WHERE user_id = ${userId} AND operation = ${contracts.update.name} AND before ->> 'placeId' = ${placeId} ORDER BY made_at`.execute(trx);
      const goesBack = <Key extends keyof Fields>(key: Key): Place[Key] => {
        const steps = log.flatMap(({ fields, counts }) => (fields[key] ? [{ from: fields[key][0], to: fields[key][1], counts }] : []));
        return (steps.findLast(({ counts }) => counts)?.to ?? steps[0]?.from ?? now[key]) as Place[Key];
      };
      const wanted = goesBack("name");
      const name = await freeName(trx, "place", userId, wanted, placeId);
      if (name !== wanted) note({ kind: "renamed", name });
      await writePlace(trx, placeId, { name, kind: goesBack("kind") });
    },
  },
);

export const remove = defineWriting(
  contracts.remove,
  async ({ viewer: { userId }, trx, refuse }, { placeId }) => {
    const { rows: cards } = await sql<{ h: string; note: string | null; free: number }>`
      UPDATE portfolio.holding h SET place_id = NULL, place_note = NULL WHERE h.user_id = ${userId} AND h.place_id = ${placeId}
      RETURNING h.holding_id::text AS h, OLD.place_note AS note, h.quantity - h.allocated AS free`.execute(trx);
    const { rows: collections } = await sql<{ id: string }>`
      SELECT collection_id::text AS id FROM portfolio.collection WHERE user_id = ${userId} AND place_id = ${placeId}`.execute(trx);
    // The database empties the place of the collections.
    const { rows: [place] } = await sql<{ row: { name: string } }>`
      DELETE FROM portfolio.place l WHERE user_id = ${userId} AND place_id = ${placeId} RETURNING to_jsonb(l) AS row`.execute(trx);
    if (!place) return refuse("notFound");
    return {
      data: { freeCopies: cards.reduce((sum, card) => sum + card.free, 0), collections: collections.length },
      before: {
        placeId,
        place: place.row,
        spots: cards.map(({ h, note }): Spot => ({ h, from: placeId, fromNote: note, to: null, toNote: null })),
        moves: Object.fromEntries(collections.map(({ id }) => [id, {}])),
        fields: { place: [placeId, null] },
      },
    };
  },
  {
    // The place comes back with its own id, so the other changes that name it can still be undone.
    undo: async ({ viewer: { userId }, trx, changeId, before: { placeId, place }, note }) => {
      const name = await freeName(trx, "place", userId, place.name);
      if (name !== place.name) note({ kind: "renamed", name });
      await sql`
        INSERT INTO portfolio.place OVERRIDING SYSTEM VALUE
        SELECT * FROM jsonb_populate_record(NULL::portfolio.place, ${JSON.stringify({ ...place, name })}::jsonb)`.execute(trx);
      await backToPlace(trx, userId, changeId, placeId);
      await collectionsBackToPlace(trx, userId, placeId);
    },
  },
);

export const putAway = defineWriting(
  contracts.putAway,
  async ({ viewer: { userId }, trx, refuse }, { holdingIds, placeId, note }) => {
    const ids = [...new Set(holdingIds)];
    const { rows: [mine] } = await sql<{ rows: number }>`
      SELECT count(*)::int AS rows FROM portfolio.holding WHERE user_id = ${userId} AND holding_id = ANY (${ids}::bigint[])`.execute(trx);
    if (mine!.rows < ids.length) refuse("notFound");
    // A card without free copies has nothing to put away, and is left out. Without a new note, a card that is already there keeps its own.
    const { rows } = await sql<Spot & { free: number }>`
      UPDATE portfolio.holding h
         SET place_id = ${placeId}::bigint,
             place_note = CASE WHEN ${placeId}::bigint IS NULL THEN NULL
                               WHEN ${note === undefined} THEN CASE WHEN h.place_id = ${placeId}::bigint THEN h.place_note END
                               ELSE ${note ?? null}::text END
       WHERE h.user_id = ${userId} AND h.holding_id = ANY (${ids}::bigint[]) AND h.quantity > h.allocated
      RETURNING h.holding_id::text AS h, OLD.place_id::text AS "from", OLD.place_note AS "fromNote", NEW.place_id::text AS "to", NEW.place_note AS "toNote",
                h.quantity - h.allocated AS free`.execute(trx);
    const moved = rows.filter((row) => row.from !== row.to || row.fromNote !== row.toNote);
    return {
      data: { cards: rows.length, copies: rows.reduce((sum, { free }) => sum + free, 0) },
      before: moved.length > 0 ? { spots: moved.map(({ free: _, ...spot }): Spot => spot) } : null,
    };
  },
  {
    // The place of somebody else, or one that does not exist.
    explain: { holding_place_id_user_id_fkey: ({ refuse }) => refuse("notFound") },
    undo: ({ viewer: { userId }, trx, changeId }) => backToPlace(trx, userId, changeId),
  },
);
