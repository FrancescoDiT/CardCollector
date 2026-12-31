// The whole catalogue of YGOPRODeck: sets, cards, printings, versions and the texts in English and Italian (WU-06).
import { sql } from "@/server/db.ts";
import type { Context } from "../../context.ts";
import type { Source } from "../../http.ts";
import { orFail, record, refreshSearch, type Run, type Stats } from "../../record.ts";
import { sourceId } from "../../sql.ts";
import { writeCards, writeItalian } from "./cards.ts";
import { writePrintings } from "./printings.ts";
import { differentCounts, writeSets } from "./sets.ts";
import { download, readAnswers, versionOf, ygoprodeck, type Answers } from "./ygoprodeck.ts";

type Counts = { sets: number; cards: number; printings: number; italian_texts: number };
const namesOf = ({ cards }: Answers) => cards.flatMap(({ card_sets: printings = [] }) => printings.map(({ set_name: name }) => name));
const countsOf = (answers: Answers): Counts => ({ sets: answers.sets.length, cards: answers.cards.length, printings: namesOf(answers).length, italian_texts: answers.italian.length });

/**
 * A readable answer with half of the cards would withdraw the other half. The comparison is with the last good answers and not with what is saved: here
 * nothing is ever taken away, so after many corrected names every good answer would be refused.
 */
async function refuseShort({ db }: Context, counts: Counts): Promise<void> {
  const { rows: [last] } = await sql<{ counts: Partial<Counts> | null }>`
    SELECT stats->'read' AS counts FROM ingest.sync_run WHERE source_id = ${sourceId("ygoprodeck")} AND job = 'cards' AND status = 'ok' ORDER BY sync_run_id DESC LIMIT 1`.execute(db);
  for (const [name, count] of Object.entries(counts) as [keyof Counts, number][]) {
    const before = last?.counts?.[name] ?? 0;
    if (count === 0 || count < before * 0.95) throw new Error(`the answer has ${count} ${name.replace("_", " ")}${before > 0 ? `, the last good one had ${before}` : ""}`);
  }
}

/** Reads and writes everything. The row of the sets is of who calls, which has already asked for the version, and the one of the cards is made here. */
export async function importYugioh(context: Context, sets: Run, from: Source): Promise<void> {
  const { db, signal } = context;
  await orFail(record(context, { job: "cards", source: "ygoprodeck", version: sets.version ?? undefined }, async (cards) => {
    await download(from);
    const answers = await readAnswers();
    const read = countsOf(answers);
    await refuseShort(context, read);
    const ofSets: Stats = { different_counts: differentCounts(answers) };
    const ofCards: Stats = { read };
    await db.transaction().execute(async (trx) => {
      const setIds = await writeSets(trx, answers.sets, namesOf(answers), ofSets);
      signal.throwIfAborted();
      const cardIds = await writeCards(trx, answers.cards, ofCards);
      signal.throwIfAborted();
      await writePrintings(trx, answers.cards, cardIds, setIds, ofCards);
      signal.throwIfAborted();
      await writeItalian(trx, answers.italian, ofCards);
    });
    Object.assign(sets.stats, ofSets); // only now it is true
    Object.assign(cards.stats, ofCards);
    await refreshSearch(context, cards);
  }));
}

/**
 * Whether this version is still to be read. Their servers can give an answer that is two days old, so it is read once more after two days, `cardsets.php`
 * included, and until that has ended well (WU-10, step 5).
 */
async function isVersionDue({ db }: Context, version: string): Promise<boolean> {
  const good = sql`ingest.sync_run WHERE source_id = ${sourceId("ygoprodeck")} AND job = 'cards' AND status = 'ok'`;
  const { rows: [read] } = await sql<{ isDue: boolean }>`
    SELECT count(*) = 0 OR now() >= min(started_at) + interval '2 days' AND max(started_at) < min(started_at) + interval '2 days' AS "isDue" FROM ${good} AND source_version = ${version}
       AND sync_run_id > coalesce((SELECT max(sync_run_id) FROM ${good} AND source_version IS DISTINCT FROM ${version}), 0)`.execute(db);
  return read!.isDue;
}

/** `run sets ygoprodeck` */
export const yugiohCatalogue = (context: Context) => readYugioh(context, ygoprodeck(context.signal));

/** The version every day, and everything only when it is due. A version that was read already asks for nothing else. */
export const readYugioh = (context: Context, from: Source) =>
  record(context, { job: "sets", source: "ygoprodeck" }, async (sets) => {
    sets.version = await versionOf(from);
    if (await isVersionDue(context, sets.version)) await importYugioh(context, sets, from);
  });
