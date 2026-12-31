// The whole catalogue of Scryfall, in English and Italian (WU-08): the sets, then the cards that it has joined or taken away, then the file of all the cards.
import { sql, type Reader } from "@/server/db.ts";
import type { Context } from "../../context.ts";
import { startOfDay } from "../../due.ts";
import { source, type Source } from "../../http.ts";
import { markBeforeLinks, writeLinks } from "../../prices/links.ts";
import { record, refreshSearch, type Run, type Stats } from "../../record.ts";
import { gameId, sourceId } from "../../sql.ts";
import { moveCards, takeOutOfOtherSets } from "../merge.ts";
import { retire } from "../write.ts";
import { writeCards } from "./cards.ts";
import { readCards, type Place } from "./file.ts";
import { movesOf, type Fate } from "./leads.ts";
import { match, type Matched } from "./match.ts";
import { applyMigrations } from "./migrations.ts";
import { leaveOut, readSaved, writePrintings } from "./printings.ts";
import { downloadCards, readMigrations, readSets, scryfall, type Migration } from "./scryfall.ts";
import { writeItalianNames } from "./set-names.ts";
import { writeSets } from "./sets.ts";
import { linksOf, savedVariants, writeVariants } from "./variants.ts";

/** `run sets scryfall` */
export const magicCatalogue = (context: Context) => importMagic(context, scryfall(context.signal));

/**
 * The sets and the merges every day, the cards only when they are due (WU-10, steps 4 and 5).
 * Without the sets the cards have no place, so when they fail the rest waits. The merges do not stop the cards.
 */
export async function importMagic(context: Context, from: Pick<Source, "json" | "save">): Promise<void> {
  const { status } = await record(context, { job: "sets", source: "scryfall" }, async (run) => {
    await writeSets(context, run, await readSets(from));
    await refreshSearch(context, run);
  });
  if (status === "failed") return;
  let migrations: Migration[] | undefined;
  await record(context, { job: "migrations", source: "scryfall" }, async (run) => {
    migrations = await readMigrations(from);
    await applyMigrations(context, run, migrations);
    await refreshSearch(context, run);
  });
  if (!(await areCardsDue(context.db))) return;
  await record(context, { job: "cards", source: "scryfall" }, async (run) => {
    migrations ??= await readMigrations(from);
    const { path, version } = await downloadCards(from);
    run.version = version;
    await importCards(context, run, path, migrations);
  });
}

/** Once a week, and when a set is out since the last good reading: the file with every card has 219 MB. */
async function areCardsDue(db: Reader): Promise<boolean> {
  const { rows: [last] } = await sql<{ now: Date; at: Date | null; hasRelease: boolean }>`
    SELECT now() AS now, r.at, EXISTS (SELECT 1 FROM catalog.card_set WHERE game_id = ${gameId("magic")} AND released_on > r.at::date AND released_on <= current_date) AS "hasRelease"
      FROM (SELECT max(started_at) AS at FROM ingest.sync_run WHERE source_id = ${sourceId("scryfall")} AND job = 'cards' AND status = 'ok') r`.execute(db);
  const { now, at, hasRelease } = last!;
  return at === null || at < startOfDay(now, 6) || hasRelease;
}

/** `run sets mtgjson` */
export const magicSetNames = (context: Context) =>
  record(context, { job: "sets", source: "mtgjson" }, async (run) => {
    await writeItalianNames(context, run, source({ perSecond: 1, signal: context.signal }));
    await refreshSearch(context, run);
  });

/** Reads the file of all the cards and writes what is new or has changed. A card that the file does not have stays: only `/migrations` says that one has gone. */
export async function importCards(context: Context, run: Run, path: string, migrations: Migration[]): Promise<void> {
  const { db, signal } = context;
  const { rows: sets } = await sql<{ id: string; setId: string }>`SELECT external_id AS id, set_id::text AS "setId" FROM catalog.set_ref WHERE source_id = ${sourceId("scryfall")}`.execute(db);
  const old = new Set(migrations.map(({ old_scryfall_id: id }) => id));
  const catalogue = await readCards(path, new Map(sets.map(({ id, setId }) => [id, setId])), old, run.stats, signal);
  const { places } = catalogue;
  if (places.length === 0) throw new Error("the file has no card in English or in Italian");

  const saved = await readSaved(db);
  const matched = match(places, saved);
  const left = await joinPrintings(context, run, places, saved, matched);
  const linksBefore = linksOf("cardmarket", matched.found, await savedVariants(db));
  await markBeforeLinks(db, "cardmarket", linksBefore); // before the transaction (04, import rule 9)

  const written: Stats = {};
  await db.transaction().execute(async (trx) => {
    const cardIds = await writeCards(trx, catalogue, written);
    signal.throwIfAborted();
    const ids = await writePrintings(trx, places, matched, cardIds, written);
    signal.throwIfAborted();
    written.printings_retired = await retire(trx, left);
    await writeVariants(trx, ids, written);
    await leaveOut(trx, catalogue.leftOut);
    signal.throwIfAborted();
    const variants = await savedVariants(trx);
    const tcgplayer = await writeLinks(trx, "tcgplayer", "magic", linksOf("tcgplayer", ids, variants));
    const cardmarket = await writeLinks(trx, "cardmarket", "magic", linksOf("cardmarket", ids, variants)); // the last one, because it can read files
    Object.assign(written, {
      links_changed: { cardmarket: cardmarket.changed, tcgplayer: tcgplayer.changed }, price_files_left_out: cardmarket.filesLeftOut,
      printings_without_english: places.filter(({ en }) => !en).length,
      printings_without_english_nor_product: places.filter(({ en, products }) => !en && products.cardmarket === null).length,
    });
  });
  Object.assign(run.stats, written); // only now it is true
  // PostgreSQL counts the rows by itself only a minute later. After the first import what comes next would take minutes and not seconds.
  await sql`ANALYZE catalog.card, catalog.card_i18n, catalog.card_ref, catalog.printing, catalog.printing_i18n, catalog.printing_ref, catalog.printing_variant, market.product_ref`.execute(db);
  await refreshSearch(context, run);
  await takeOutOfOtherSets(context, run.stats);
}

/**
 * Two saved printings can be one number of the file, without a word in `/migrations`. Then what people have follows the ids, as in a merge.
 * Answers with the printings that are left without an id. One that has to be split in two only counts: the new printing does not exist yet.
 */
async function joinPrintings(context: Context, run: Run, places: Place[], { refs, ids }: Awaited<ReturnType<typeof readSaved>>, { found }: Matched): Promise<string[]> {
  const fates = new Map<string, Fate>();
  let split = 0;
  for (const place of places) {
    const to = found.get(place);
    for (const id of [place.en?.id, place.it?.id]) {
      const from = id && refs.get(id);
      if (!from || from === to) continue;
      if (to) fates.set(id, { to });
      else split++;
    }
  }
  run.stats.languages_split = split;
  const { merges, left } = movesOf(ids, fates);
  await moveCards(context, merges, run.stats);
  const listed = new Set(found.values());
  return left.filter((id) => !listed.has(id));
}
