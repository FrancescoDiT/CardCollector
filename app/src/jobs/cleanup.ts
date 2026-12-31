// What nobody needs any more: changes that can no longer be undone, ended sessions, forgotten drafts, old rows of the log, emptied kinds of copy, deleted photos.
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { sql, type Reader } from "@/server/db.ts";
import type { Context } from "./context.ts";
import { reasonOf, record } from "./record.ts";

/** Each line is on its own, so one that fails does not stop the others. The counts go in the log by these names. */
const LINES: Readonly<Record<string, (db: Reader) => Promise<number>>> = {
  // The oldest rows of a person go together, never one from the middle, and only when none of them was undone after the first one that stays: that undo still reads them.
  changes: rows(sql`
    DELETE FROM portfolio.change c USING (
           SELECT user_id, max(made_at) AS until
             FROM (SELECT user_id, made_at, max(undone_at) OVER w AS undone, lead(made_at) OVER w AS next
                     FROM portfolio.change WINDOW w AS (PARTITION BY user_id ORDER BY made_at)) o
            WHERE made_at < current_date - 1 AND (undone < next) IS NOT FALSE
            GROUP BY user_id) k
     WHERE c.user_id = k.user_id AND c.made_at <= k.until`),
  // of who does not sign in again
  sessions: rows(sql`DELETE FROM auth.session WHERE expires_at < now()`),
  drafts: rows(sql`
    DELETE FROM portfolio.import_draft d
     WHERE d.updated_at < now() - interval '7 days' OR (d.updated_at < current_date
       AND EXISTS (SELECT 1 FROM portfolio.import_batch b WHERE b.import_batch_id = d.import_batch_id)
       AND NOT EXISTS (SELECT 1 FROM portfolio.import_draft_row r WHERE r.import_draft_id = d.import_draft_id AND r.state <> 'ready'))`),
  // Also of `backup`. The last good one of each job stays, and so do all those with a source: they say which days of prices are loaded.
  runs: rows(sql`
    DELETE FROM ingest.sync_run r WHERE r.source_id IS NULL AND r.started_at < now() - interval '90 days'
       AND EXISTS (SELECT 1 FROM ingest.sync_run n WHERE n.source_id IS NULL AND n.job = r.job AND n.status = 'ok' AND n.started_at > r.started_at)`),
  emptied,
  photos: photosWithoutRow,
  photoDays: deletedPhotos,
};

export const cleanup = (context: Context) =>
  record(context, { job: "cleanup" }, async ({ stats }) => {
    const failed: string[] = [];
    for (const [name, line] of Object.entries(LINES)) {
      context.signal.throwIfAborted();
      await line(context.db).then((count) => void (stats[name] = count), (error: unknown) => failed.push(`${name}: ${reasonOf(error)}`));
    }
    if (failed.length > 0) throw new Error(failed.join("; "));
  });

function rows(statement: ReturnType<typeof sql>) {
  return async (db: Reader) => Number((await statement.execute(db)).numAffectedRows);
}

/** Without the condition on `deleted_at`, because the things of a deleted account are cleaned too. */
const lockPerson = (db: Reader, userId: string) => sql`SELECT 1 FROM portfolio.app_user WHERE user_id = ${userId} FOR NO KEY UPDATE`.execute(db);

/** The kinds of copy emptied by an undo. They wait for a night when the person has nothing left to undo, because a change can still name them. */
async function emptied(db: Reader): Promise<number> {
  const { rows: people } = await sql<{ id: string }>`SELECT user_id::text AS id FROM portfolio.app_user ORDER BY user_id`.execute(db);
  let count = 0;
  for (const { id } of people) {
    count += await db.transaction().execute(async (trx) => {
      await lockPerson(trx, id); // it never meets an addition of the same card
      return rows(sql`
        DELETE FROM portfolio.holding h
         WHERE h.user_id = ${id} AND h.quantity = 0 AND h.place_id IS NULL AND h.place_note IS NULL
           AND NOT EXISTS (SELECT 1 FROM portfolio.movement m WHERE m.holding_id = h.holding_id)
           AND NOT EXISTS (SELECT 1 FROM portfolio.holding_photo f WHERE f.holding_id = h.holding_id)
           AND NOT EXISTS (SELECT 1 FROM portfolio.change c WHERE c.user_id = h.user_id)`)(trx);
    });
  }
  return count;
}

// ---------- photos ----------

const DAY = 24 * 60 * 60_000;
/** As the app calls them: the person and the upload. */
const PHOTO = /^(\d{1,18})-[a-z0-9-]+\.jpg$/;
const folder = (...path: string[]) => join(process.env.DATA_DIR!, "photos", ...path);
/** For what is not there: the app has moved the file meanwhile, or nothing was ever put in that folder. */
const ifMissing = <T>(value: T) => (error: unknown) => {
  if ((error as NodeJS.ErrnoException).code === "ENOENT") return value;
  throw error;
};

/** The files that are there for more than a day. Of `ctime`, because a move does not change `mtime`. */
async function olderThanADay(path: string): Promise<string[]> {
  const names: string[] = [];
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const { ctimeMs } = await stat(join(path, entry.name)).catch(ifMissing({ ctimeMs: Infinity }));
    if (Date.now() - ctimeMs > DAY) names.push(entry.name);
  }
  return names;
}

const withoutRow = async (db: Reader, names: string[]) =>
  (await sql<{ name: string }>`SELECT f.name FROM unnest(${names}::text[]) f (name) WHERE NOT EXISTS (SELECT 1 FROM portfolio.holding_photo p WHERE p.file_name = f.name)`.execute(db)).rows.map(({ name }) => name);

/** First the files, then the rows: in the other order a photo of now would look like one without its row. The number of the ones that were moved. */
async function photosWithoutRow(db: Reader): Promise<number> {
  const [large, small] = [await olderThanADay(folder()), await olderThanADay(folder("small")).catch(ifMissing<string[]>([]))];
  const lost = await withoutRow(db, large.filter((name) => PHOTO.test(name)));
  if (lost.length > 20) throw new Error(`${lost.length} photos have no row. Has the database been restored from an older day? Nothing was moved`);

  const { rows: [today] } = await sql<{ day: string }>`SELECT current_date::text AS day`.execute(db);
  let moved = 0;
  for (const name of lost) {
    await mkdir(folder("deleted", today!.day), { recursive: true });
    moved += await db.transaction().execute(async (trx) => {
      await lockPerson(trx, PHOTO.exec(name)![1]!); // an undo can be writing the row. Nobody can for an account that was erased
      if ((await withoutRow(trx, [name])).length === 0) return 0;
      return rename(folder(name), folder("deleted", today!.day, name)).then(() => 1, ifMissing(0));
    });
  }
  // The app makes a small one again when it is missing, and a partial one has never been a photo.
  const useless = new Set(await withoutRow(db, small.filter((name) => PHOTO.test(name))));
  for (const name of small) if (useless.has(name) || name.endsWith(".partial")) await rm(folder("small", name), { force: true });
  return moved;
}

/** The deleted photos can come back until the end of the day after (rule 6 for the app of 04). The number of days that went away. */
async function deletedPhotos(db: Reader): Promise<number> {
  const { rows: [yesterday] } = await sql<{ day: string }>`SELECT (current_date - 1)::text AS day`.execute(db);
  const days = await readdir(folder("deleted"), { withFileTypes: true }).catch(ifMissing([]));
  const old = days.filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(entry.name) && entry.name < yesterday!.day);
  for (const { name } of old) await rm(folder("deleted", name), { recursive: true, force: true });
  return old.length;
}
