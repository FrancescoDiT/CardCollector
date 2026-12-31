// The history: what came in and went out, day by day, with an imported file as one item (WU-45, step 10).
import "server-only";
import type { z } from "zod";
import type { history, importRows, ImportItem, Movement } from "@/contracts/copies.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import { wordsOf } from "@/lib/words.ts";
import { ofGame } from "../collections/limits.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { found } from "../sql/search.ts";
import type { Subject } from "../subject.ts";
import { movementsOf, newestFirst } from "./movements.ts";
import { waitingDay } from "./waiting.ts";

type History = z.input<typeof history.output>;
type Asked = z.output<typeof history.input>;

const pageAt = (page: number) => sql`LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`;
const pagesOf = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));

/** FROM and WHERE of the movements that pass the filters, rows `m`. The catalogue is read only for a game or for words. */
async function passing({ userId }: Subject, { game, search, kind, days }: Omit<Asked, "page">) {
  const withWords = wordsOf(search).length > 0;
  const cards = game === null && !withWords ? sql`` : sql`JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)`;
  return sql`FROM portfolio.movement m
     WHERE m.holding_id IN (SELECT h.holding_id FROM portfolio.holding h ${cards} ${withWords ? sql`JOIN catalog.printing_search s USING (printing_id)` : sql``}
                             WHERE h.user_id = ${userId} AND ${await ofGame(game)} AND ${found(search)})
       AND ${kind === null ? sql`true` : sql`m.kind = ${kind}`} AND ${days === null ? sql`true` : sql`m.occurred_on > current_date - ${days}::int`}`;
}

/** An addition that was undone or cancelled does not count: who has nothing else sees the page of the beginning again. */
async function neverUsed({ userId }: Subject, { game }: Asked): Promise<boolean> {
  const { rows } = await sql`
    SELECT 1 FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
     WHERE h.user_id = ${userId} AND ${await ofGame(game)} AND EXISTS (SELECT 1 FROM portfolio.movement m WHERE m.holding_id = h.holding_id) LIMIT 1`.execute(db);
  return rows.length === 0;
}

type Totals = Pick<History, "total" | "rows" | "copiesIn" | "copiesOut" | "days" | "waitingFrom">;
type Chosen = { movementId: string; file: Omit<z.input<typeof ImportItem>, "type"> | null };

export async function historyPage(owner: Subject, viewer: Looks, asked: Asked): Promise<History> {
  const { page } = asked;
  const { rows: [answer] } = await sql<Totals & { chosen: Chosen[] }>`
    WITH hits AS MATERIALIZED (
      SELECT m.movement_id, m.import_batch_id, m.occurred_on, m.created_at, m.delta ${await passing(owner, asked)}
    ), items AS MATERIALIZED (     -- a movement alone, or a whole file under its last day
      SELECT movement_id AS id, NULL::bigint AS file_id, occurred_on AS last, created_at FROM hits WHERE import_batch_id IS NULL
       UNION ALL
      SELECT max(movement_id), import_batch_id, max(occurred_on), max(created_at) FROM hits WHERE import_batch_id IS NOT NULL GROUP BY import_batch_id
    ), page AS MATERIALIZED (SELECT * FROM items ORDER BY last DESC, created_at DESC, id DESC ${pageAt(page)}
    ), files AS (
      SELECT hits.import_batch_id AS file_id, count(*) AS rows, sum(delta) AS copies, min(occurred_on) AS first, max(occurred_on) AS last
        FROM hits WHERE hits.import_batch_id IN (SELECT file_id FROM page) GROUP BY hits.import_batch_id
    ), days AS (     -- also the movements on another page, but not the rows of a file that is under another day
      SELECT hits.occurred_on AS day, coalesce(sum(delta) FILTER (WHERE delta > 0), 0) AS "copiesIn", coalesce(-sum(delta) FILTER (WHERE delta < 0), 0) AS "copiesOut"
        FROM hits LEFT JOIN items file ON file.file_id = hits.import_batch_id
       WHERE hits.occurred_on IN (SELECT last FROM page) AND (hits.import_batch_id IS NULL OR file.last = hits.occurred_on) GROUP BY hits.occurred_on
    )
    SELECT (SELECT count(*)::int FROM items) AS total, count(*)::int AS rows,
           coalesce(sum(delta) FILTER (WHERE delta > 0), 0)::int AS "copiesIn", coalesce(-sum(delta) FILTER (WHERE delta < 0), 0)::int AS "copiesOut",
           (SELECT coalesce(jsonb_agg(to_jsonb(days) ORDER BY day DESC), '[]') FROM days) AS days, ${waitingDay(owner)} AS "waitingFrom",
           (SELECT coalesce(jsonb_agg(jsonb_build_object('movementId', page.id::text, 'file', CASE WHEN b.import_batch_id IS NOT NULL THEN jsonb_build_object(
                     'importId', b.import_batch_id::text, 'fileName', b.file_name, 'importedAt', to_char(b.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                     'rows', files.rows, 'allRows', (SELECT count(*) FROM portfolio.movement every WHERE every.import_batch_id = b.import_batch_id),
                     'copies', files.copies, 'firstDay', files.first, 'lastDay', files.last) END) ORDER BY page.last DESC, page.created_at DESC, page.id DESC), '[]')
              FROM page LEFT JOIN files USING (file_id) LEFT JOIN portfolio.import_batch b ON b.import_batch_id = page.file_id) AS chosen
      FROM hits`.execute(db);
  const { chosen, ...totals } = answer!;
  const movements = new Map((await movementsOf(owner, viewer, chosen.flatMap(({ movementId, file }) => (file ? [] : movementId)))).map((one) => [one.movementId, one]));
  const items = chosen.flatMap(({ movementId, file }): History["items"] => {
    const movement = movements.get(movementId);
    return file ? [{ type: "import", ...file }] : movement ? [{ type: "movement", ...movement }] : [];
  });
  return { ...totals, items, page, pages: pagesOf(totals.total), neverUsed: totals.total === 0 && (await neverUsed(owner, asked)) };
}

/** A page of the rows of a file that pass the filters. Null when the person has no such file. */
export async function rowsOfFile(owner: Subject, viewer: Looks, { importId, page, ...asked }: z.output<typeof importRows.input>) {
  const { rows: [answer] } = await sql<{ known: boolean; total: number; ids: string[] }>`
    WITH hits AS MATERIALIZED (SELECT m.movement_id, m.occurred_on, m.created_at ${await passing(owner, asked)} AND m.import_batch_id = ${importId})
    SELECT EXISTS (SELECT 1 FROM portfolio.import_batch WHERE import_batch_id = ${importId} AND user_id = ${owner.userId}) AS known, (SELECT count(*)::int FROM hits) AS total,
           ARRAY(SELECT m.movement_id::text FROM hits m ORDER BY ${newestFirst} ${pageAt(page)}) AS ids`.execute(db);
  const { known, total, ids } = answer!;
  const items: z.input<typeof Movement>[] = await movementsOf(owner, viewer, ids);
  return known ? { items, page, pages: pagesOf(total), total } : null;
}
