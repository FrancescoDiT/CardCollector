// The part `prices cardmarket`: every saved file that is not loaded yet becomes the current prices, and its day is computed again for everybody (WU-11, steps 2 to 6).
import { sql, type Reader } from "@/server/db.ts";
import { WrongWords, type Context } from "../context.ts";
import { source } from "../http.ts";
import { record } from "../record.ts";
import { linkedVersions, writeCurrent } from "./current.ts";
import { nameOf, pricesOf, savedFiles, type Game, type SavedFile } from "./files.ts";
import { markValueDue } from "./links.ts";
import { downloadSingles } from "./singles.ts";

/** `--from 2026-12-01` loads again every file from that day, the names of some files only those, and without words what has no good row. */
export async function prices(context: Context, words: string[]): Promise<void> {
  const { db, signal } = context;
  const files = await chosen(db, words);
  const cardmarket = source({ perSecond: 10, signal });
  for (const [game, days] of Map.groupBy(files, (file) => file.game)) {
    // An old list does not have the cards of the last expansions, and nothing would say that they have no price. So without a new one each file fails, and waits.
    const versions = downloadSingles(cardmarket, game).then((singles) => linkedVersions(db, game, singles));
    versions.catch(() => {});
    try {
      for (const file of days) {
        signal.throwIfAborted();
        await record(context, { job: "prices", source: "cardmarket", version: file.day, game }, async ({ stats }) => {
          const linked = await versions;
          signal.throwIfAborted();
          const found = await pricesOf(file, linked);
          await db.transaction().execute((trx) => writeCurrent(trx, file.day, found));
          const { rows: people } = await sql<{ userId: string }>`SELECT user_id::text AS "userId" FROM portfolio.app_user ORDER BY user_id`.execute(db);
          for (const { userId } of people) await markValueDue(db, userId, file.day);
          Object.assign(stats, { linked: linked.length, prices: found.length });
        });
      }
    } finally {
      await versions.catch(() => {}); // after a stop too, the download has cleaned up behind itself
    }
  }
}

async function chosen(db: Reader, words: string[]): Promise<SavedFile[]> {
  const [saved, games] = [await savedFiles(), await linkedGames(db)];
  const files = saved.filter(({ game }) => games.includes(game));
  if (words[0] === "--from") {
    const [, from = "", ...more] = words;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || more.length > 0) throw new WrongWords("--from needs one day, like 2026-12-25");
    return files.filter(({ day }) => day >= from);
  }
  if (words.length > 0) {
    const unknown = words.filter((word) => !saved.some((file) => nameOf(file) === word));
    if (unknown.length > 0) throw new WrongWords(`There is no file ${unknown.join(", ")}`);
    return files.filter((file) => words.includes(nameOf(file)));
  }
  const { rows } = await sql<{ name: string }>`SELECT source_version || '/' || (stats ->> 'game') AS name FROM ingest.sync_run WHERE job = 'prices' AND status = 'ok'`.execute(db);
  const loaded = new Set(rows.map(({ name }) => name));
  return files.filter((file) => !loaded.has(nameOf(file)));
}

/** The games with links to Cardmarket. A file of the others would find none, count as loaded, and never be read again. */
export async function linkedGames(db: Reader): Promise<Game[]> {
  const { rows } = await sql<{ code: Game }>`
    SELECT g.code FROM catalog.game g WHERE EXISTS (
      SELECT 1 FROM market.product_ref r JOIN ingest.source s USING (source_id) JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
       WHERE s.code = 'cardmarket' AND p.game_id = g.game_id) ORDER BY g.game_id`.execute(db);
  return rows.map(({ code }) => code);
}
