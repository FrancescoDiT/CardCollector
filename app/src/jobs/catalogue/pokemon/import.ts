// The Pokémon catalogue from TCGdex, in English and Italian: first the sets, then the cards, one set in each transaction.
import { sql } from "@/server/db.ts";
import type { Context } from "../../context.ts";
import { startOfDay } from "../../due.ts";
import { SourceError } from "../../http.ts";
import { markBeforeLinks, writeLinks } from "../../prices/links.ts";
import { reasonOf, record, refreshSearch, type Run, type Stats } from "../../record.ts";
import { sourceId } from "../../sql.ts";
import { retireOthers, writeCards } from "./cards.ts";
import { setsToRead, type ListedSet, type SavedSet } from "./due.ts";
import { writeSet } from "./sets.ts";
import { tcgdex, type SetAnswer, type Tcgdex } from "./tcgdex.ts";
import { linksOf, savedVersions, sharedProducts, writeVersions, type Plan, type Saved } from "./variants.ts";
import { listedIn, toWrite, type Listed } from "./versions.ts";

/** How many sets can be missing when the first import is over. With more of them it is the source or the network that does not work. */
const MAY_MISS = 10;

/**
 * `run sets tcgdex` reads the whole catalogue the first time, and after a stop or a failure it goes on from the sets that are missing. Once a row `cards` has
 * ended well it reads only the sets that are due (due.ts). `run sets tcgdex base1 me06` reads only those, also when they were read already. During the first
 * import such a row ends as `failed`, because the others are missing: a good one would turn on the daily work and the prices (../../due.ts).
 * One set that never answers does not keep the prices of all the others waiting: with a few of them the first import is over, and each day asks for them again.
 */
export async function pokemonCatalogue(context: Context, only: string[], perSecond?: number): Promise<void> {
  const { db } = context;
  const from = await tcgdex(context, perSecond);
  let isFirst = false;
  let ids = only;
  const { status } = await record(context, { job: "sets", source: "tcgdex" }, async (run) => {
    const log = await readLog(db);
    isFirst = log.isFirst;
    if (only.length === 0) {
      const listed = await from.sets();
      if (isFirst) ids = listed.map(({ id }) => id).filter((id) => !log.readAt.has(id));
      else ids = await dueToday(context, from, run, listed, log);
    }
    if (isFirst) await writeAllSets(context, from, run, ids);
  });
  if (status === "failed" || (!isFirst && ids.length === 0)) return;
  await record(context, { job: "cards", source: "tcgdex" }, async (run) => {
    const lost = await importCards(context, from, run, ids);
    const isOver = isFirst && only.length === 0 && lost.length <= MAY_MISS;
    if (lost.length > 0 && !isOver) throw new Error(notRead(lost));
    if (isFirst && only.length > 0) throw new Error(`only these sets were asked for: ${only.join(", ")}`);
    if (lost.length > 0) run.partial(notRead(lost));
  });
}

const notRead = (lost: string[]) => `sets not read: ${lost.join("; ")}`;

type Log = { now: Date; isFirst: boolean; readAt: ReadonlyMap<string, Date> };
/** Whether the first import is still to end, and when each set was read well the last time: a row `cards` that has failed has read some of them too. */
async function readLog(db: Context["db"]): Promise<Log> {
  const cards = sql`ingest.sync_run WHERE source_id = ${sourceId("tcgdex")} AND job = 'cards'`;
  const { rows: [now] } = await sql<Omit<Log, "readAt">>`SELECT now() AS now, NOT EXISTS (SELECT 1 FROM ${cards} AND status IN ('ok', 'partial')) AS "isFirst"`.execute(db);
  const { rows: read } = await sql<{ id: string; at: Date }>`
    SELECT id, max(started_at) AS at FROM (SELECT started_at, jsonb_array_elements_text(stats -> 'sets_read') AS id FROM ${cards}) r GROUP BY id`.execute(db);
  return { ...now!, readAt: new Map(read.map(({ id, at }) => [id, at])) };
}

/** The sets to read today. A new one is written only with its cards, so when they fail the next reading finds it again. */
async function dueToday(context: Context, from: Tcgdex, run: Run, listed: ListedSet[], { now, readAt }: Log): Promise<string[]> {
  const { rows } = await sql<Omit<SavedSet, "readAt">>`
    SELECT r.external_id AS id, s.card_count AS cards, i.set_id IS NOT NULL AS "hasItalian", coalesce(s.released_on >= current_date - 42, false) AS "isRecent"
      FROM catalog.set_ref r JOIN catalog.card_set s USING (set_id) LEFT JOIN catalog.card_set_i18n i ON i.set_id = s.set_id AND i.lang_code = 'it'
     WHERE r.source_id = ${sourceId("tcgdex")}`.execute(context.db);
  const saved = new Map(rows.map((set) => [set.id, { ...set, readAt: readAt.get(set.id) }]));
  const ids = setsToRead(listed, [...saved.values()], startOfDay(now));
  // The list does not say which sets are digital, so the ones that are not saved are read every day. One that does not answer is asked again with its cards.
  const digital = new Set<string>();
  await eachSet(context, ids.filter((id) => !saved.has(id)), async (id) => void ((await from.set(id)).isDigital && digital.add(id)));
  const due = ids.filter((id) => !digital.has(id));
  Object.assign(run.stats, { listed: listed.length, digital: digital.size, due });
  return due;
}

/** All of them before the cards, which take hours. A set that cannot be read is asked again with its cards, and that answer decides. */
async function writeAllSets(context: Context, from: Tcgdex, run: Run, ids: string[]): Promise<void> {
  Object.assign(run.stats, { sets: 0, digital: 0 });
  const lost = await eachSet(context, ids, async (id) => {
    const set = await from.set(id);
    if (!set.isDigital) await context.db.transaction().execute((trx) => writeSet(trx, set));
    add(run.stats, set.isDigital ? { digital: 1 } : { sets: 1 });
  });
  if (lost.length > 0) run.partial(notRead(lost));
}

/**
 * Reads these sets and writes each one with its cards, in the row of the log of who asks. A digital set is left out. The ids of the ones that are saved
 * go in the list `sets_read` of that row. One that cannot be read does not stop the others: the answer says which ones.
 */
async function importCards(context: Context, from: Tcgdex, run: Run, ids: string[]): Promise<string[]> {
  const lost = await eachSet(context, ids, async (id) => add(run.stats, await importSet(context, from, run, id)));
  add(run.stats, { shared_products: await sharedProducts(context.db, ids) });
  if (run.stats.versions_left_out) run.partial("some versions have a finish or a size that we do not have");
  await refreshSearch(context, run);
  return lost;
}

/** Does the work for each set, and answers with the ones where it failed. After too many requests it stops asking. */
async function eachSet({ signal }: Context, ids: string[], work: (id: string) => Promise<void>): Promise<string[]> {
  const lost: string[] = [];
  for (const [i, id] of ids.entries()) {
    signal.throwIfAborted();
    try {
      await work(id);
    } catch (error) {
      signal.throwIfAborted();
      lost.push(`${id} (${reasonOf(error)})`);
      if (error instanceof SourceError && error.status === 429) return [...lost, ...ids.slice(i + 1)];
    }
  }
  return lost;
}

/** What a set adds to `stats`. A number is added to the one of the other sets, a list and an object get longer. */
type Notes = Record<string, number | string[] | Record<string, unknown>>;
function add(stats: Stats, notes: Notes): void {
  for (const [name, value] of Object.entries(notes)) {
    if (typeof value === "number") stats[name] = ((stats[name] as number | undefined) ?? 0) + value;
    else if (Array.isArray(value)) stats[name] = [...((stats[name] as string[] | undefined) ?? []), ...value];
    else stats[name] = { ...(stats[name] as object | undefined), ...value };
    if (typeof value === "object" && Object.keys(stats[name] as object).length === 0) delete stats[name];
  }
}

async function importSet({ db }: Context, from: Tcgdex, run: Run, id: string): Promise<Notes> {
  const set = await from.set(id);
  if (set.isDigital) return { digital: 1 };
  await refuseHalfAList(db, set);
  const { cards, without } = await from.cards(set);

  const saved = await savedVersions(db, cards.map(({ en }) => en.id));
  const listed = cards.map(({ en }) => [en.id, listedIn(en)] as const);
  const plans = cards.map(({ en }, at): Plan => ({ card: en.id, ...toWrite(en, listed[at]![1], saved.get(en.id) ?? []) }));
  // Before the transaction (04, import rule 9). A version that is new has nobody yet.
  await markBeforeLinks(db, "cardmarket", linksOf(plans, saved, "cardmarket"));

  return db.transaction().execute(async (trx) => {
    const setId = await writeSet(trx, set);
    const added = await writeCards(trx, setId, cards);
    const retired = await retireOthers(trx, setId, set.en.cards.map((card) => card.id));
    const kept = await writeVersions(trx, plans);
    await sql`
      UPDATE ingest.sync_run SET stats = jsonb_set(stats, '{sets_read}', coalesce(stats -> 'sets_read', '[]') || to_jsonb(${id}::text)) WHERE sync_run_id = ${run.id}`.execute(trx);
    const written = await savedVersions(trx, cards.map(({ en }) => en.id));
    const links = { cardmarket: linksOf(plans, written, "cardmarket"), tcgplayer: linksOf(plans, written, "tcgplayer") };
    await writeLinks(trx, "tcgplayer", "pokemon", links.tcgplayer);
    const { filesLeftOut } = await writeLinks(trx, "cardmarket", "pokemon", links.cardmarket); // the last one: it can read files for some seconds
    const linked = new Set(links.cardmarket.map(({ variantId }) => variantId));
    return {
      ...notesOf(new Map(listed), plans, written),
      sets: 1, cards: cards.length, cards_added: added, italian_names: cards.filter(({ it }) => it).length, italian_images: cards.filter(({ it }) => it?.image).length,
      cards_linked: plans.filter(({ card }) => written.get(card)?.some(({ variantId, products }) => linked.has(variantId) || products.cardmarket.length > 0)).length,
      cards_withdrawn: retired, cards_without_answer: without, made_up_but_used: kept,
      different_counts: set.en.cards.length === set.en.cardCount.total ? {} : { [id]: { said: set.en.cardCount.total, listed: set.en.cards.length } },
      price_files_left_out: filesLeftOut,
    };
  });
}

/** An answer with a part of the cards would withdraw the others. */
async function refuseHalfAList(db: Context["db"], { en }: SetAnswer): Promise<void> {
  const { rows: [saved] } = await sql<{ cards: number }>`
    SELECT count(*)::integer AS cards FROM catalog.printing p JOIN catalog.set_ref r USING (set_id)
     WHERE r.source_id = ${sourceId("tcgdex")} AND r.external_id = ${en.id} AND p.retired_on IS NULL`.execute(db);
  if (en.cards.length < saved!.cards / 2) throw new Error(`it lists ${en.cards.length} cards, and ${saved!.cards} are saved`);
}

/** What the versions leave to look at by hand. */
function notesOf(listed: ReadonlyMap<string, Listed>, plans: Plan[], written: Saved): Notes {
  const all = [...listed];
  const only = <Value>(value: (one: Listed) => Value, has: (value: Value) => boolean) =>
    Object.fromEntries(all.map(([card, one]) => [card, value(one)] as const).filter(([, found]) => has(found)));
  const some = (list: string[]) => list.length > 0;
  /** The products of a repeated version that are not its link. */
  const others = (card: string, source: "cardmarket" | "tcgplayer") => {
    const linked = new Set(linksOf(plans.filter((plan) => plan.card === card), written, source).map(({ externalId }) => externalId));
    return listed.get(card)!.versions.flatMap(({ products }) => products[source]).filter((id) => !linked.has(id));
  };
  return {
    versions: plans.reduce((sum, { versions }) => sum + versions.length, 0),
    versions_of_other_products: all.reduce((sum, [, { otherProducts }]) => sum + otherProducts, 0),
    repeated_versions: Object.fromEntries(all.filter(([, { isRepeated }]) => isRepeated).map(([card]) => [card, { cardmarket: others(card, "cardmarket"), tcgplayer: others(card, "tcgplayer") }])),
    lists_made_up: all.filter(([, { from }]) => from !== "real").length,
    cards_without_finishes: all.filter(([, { from }]) => from === "unknown").length,
    versions_left_out: only(({ leftOut }) => leftOut, some),
    unknown_price_names: only(({ unknownPrices }) => unknownPrices, some),
    spellings: Object.assign({}, ...all.map(([, { spellings }]) => spellings)) as Record<string, string>,
  };
}
