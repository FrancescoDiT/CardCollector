// How the copies and the pockets of a collection move, and how one change is taken back when others have come after it (WU-47, steps 7 to 11, WU-48, steps 4 to 7).
// Nothing else writes `collection_item` and `binder_pocket`. Every change saves in `before.moves`, by id of the collection, what it has moved.
// An undo reads all of them, also the undone ones: the log without those says how things would be if they had never been made.
import "server-only";
import { sql, type Reader, type Trx } from "../db.ts";
import { givePockets } from "../sql/pockets.ts";

/** The three limits of a collection: ids, or null. */
export type Goal = { game: string | null; set: string | null; custom: string | null };
/** Copies of one record (`h`) that have left. Whose they were: `old`, there before every change of the log, and `from`, how many of each addition. */
export type Left = { h: string; v: string; at: string; old: number; from: Record<string, number> };
/** Copies that wait until one of the changes in `by` is taken back, because those are why the collection does not take them. `since`: when they left, in microseconds. */
export type Waiting = Left & { by: string[]; since: number };
/** A version (`v`) and its pocket before and after, from 1. Null is "not inside". */
export type PocketMove = { v: string; was: number | null; now: number | null };
export type Moves = {
  in?: { h: string; n: number }[];
  /** They came in with the plus of a counter. */
  counter?: true;
  out?: Left[];
  pockets?: PocketMove[];
  /** A record that took the moment of an older one of its version: its own moment, the one it took. */
  inherit?: { h: string; own: string; took: string }[];
  goal?: [Goal, Goal];
  /** Only an undo writes it. */
  sent?: Waiting[];
  /** Only the undo of a deleted custom set writes it: this collection stayed as it was, so for it the deletion still counts. */
  kept?: true;
};
/** `made` and `undone` in microseconds: a Date would lose them. */
export type Entry = { changeId: string; made: number; undone: number | null; moves: Moves };
export type Inside = { h: string; v: string; n: number; at: string; us: number };

const MICROSECONDS = (column: string) => sql.raw(`(extract(epoch FROM ${column}) * 1000000)::bigint::float8`);

// ---------- what is there now, and the log ----------

/** The changes of a collection, oldest first, the undone ones too. `takeCopies` does not need the pockets, which are the largest part. */
export async function logOf(trx: Trx, userId: string, collection: string, pockets = true): Promise<Entry[]> {
  const { rows } = await sql<Entry>`
    SELECT change_id AS "changeId", ${MICROSECONDS("made_at")} AS made, ${MICROSECONDS("undone_at")} AS undone,
           (before -> 'moves' -> ${collection}) ${sql.raw(pockets ? "" : "- 'pockets'")} AS moves
      FROM portfolio.change WHERE user_id = ${userId} AND before -> 'moves' ? ${collection} ORDER BY made_at`.execute(trx);
  return rows;
}

const saveMoves = (trx: Trx, userId: string, collection: string, { changeId, moves }: Entry) =>
  sql`UPDATE portfolio.change SET before = jsonb_set(before, ARRAY['moves', ${collection}], ${JSON.stringify(moves)}::jsonb)
       WHERE user_id = ${userId} AND change_id = ${changeId}`.execute(trx);

/** The records inside, by the moment in which they came. `at` is a text in UTC, so two of them can be compared as they are. */
export async function inside(trx: Trx, collection: string): Promise<Inside[]> {
  const { rows } = await sql<Inside>`
    SELECT i.holding_id::text AS h, h.variant_id::text AS v, i.quantity AS n, (i.added_at AT TIME ZONE 'UTC')::text || '+00' AS at, ${MICROSECONDS("i.added_at")} AS us
      FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id)
     WHERE i.collection_id = ${collection} ORDER BY i.added_at, i.holding_id`.execute(trx);
  return rows;
}

/** The pocket of each version, from 1. */
export async function positions(q: Reader, collection: string): Promise<Map<string, number>> {
  const { rows } = await sql<{ v: string; pos: number }>`
    SELECT variant_id::text AS v, (page - 1) * 9 + pocket AS pos FROM portfolio.binder_pocket WHERE collection_id = ${collection}`.execute(q);
  return new Map(rows.map(({ v, pos }) => [v, pos]));
}

/** What to save in `pockets`. An order saves `all`, also the versions that did not move: otherwise an older undo would move a card that somebody has just left there. */
export const changedPockets = (was: Map<string, number>, now: Map<string, number>, all = false): PocketMove[] =>
  [...new Set([...was.keys(), ...now.keys()])].map((v) => ({ v, was: was.get(v) ?? null, now: now.get(v) ?? null })).filter((p) => all || p.was !== p.now);

// ---------- whose the copies are ----------

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
/** The rows of one record in a part of the log, or of one version in `pockets`. Each list is indexed once, because a selection has 500 cards and a new set 4,000.
 *  So a list of the log is replaced, never made longer or shorter. */
const indexes = new WeakMap<object, Map<string, unknown[]>>();
function rowsOf<Row extends { h: string } | { v: string }>(list: Row[] | undefined, id: string): Row[] {
  if (!list) return [];
  let index = indexes.get(list) as Map<string, Row[]> | undefined;
  if (!index) indexes.set(list, (index = Map.groupBy(list, (row) => ("h" in row ? row.h : row.v))));
  return index.get(id) ?? [];
}
/** A change that is not undone, or that is still true for this collection. */
const counts = ({ undone, moves }: Entry) => undone === null || moves.kept === true;
const outOf = ({ moves }: Entry, h: string): Left[] => [...rowsOf(moves.out, h), ...rowsOf(moves.sent, h)];
/** More rows when an import has joined two records since (src/jobs/catalogue/merge.ts). */
const brought = ({ moves }: Entry, h: string) => sum(rowsOf(moves.in, h).map(({ n }) => n));

/** What an addition still has inside: what it brought, less what has left since. */
function stillHas(log: Entry[], e: Entry, h: string): number {
  const n = brought(e, h);
  return n === 0 ? 0 : Math.max(0, n - sum(log.flatMap((o) => outOf(o, h)).map((o) => o.from[e.changeId] ?? 0)));
}

/** Copies have no name, so one rule says whose they are: the last ones that came in are the first to leave. */
function whose(log: Entry[], h: string, n: number): Pick<Left, "old" | "from"> {
  const from: Record<string, number> = {};
  for (const e of log.toReversed()) {
    const takes = counts(e) ? Math.min(n, stillHas(log, e, h)) : 0;
    if (takes > 0) from[e.changeId] = takes;
    n -= takes;
  }
  return { old: n, from };
}

/** Its additions, oldest first. The copies of one that has expired (WU-54, step 7) are old ones by now. */
const additionsOf = (o: Left, log: Entry[]) => log.flatMap((e) => (o.from[e.changeId] ? [{ e, n: o.from[e.changeId]! }] : []));
const oldOf = (o: Left, log: Entry[]) => o.old + sum(Object.values(o.from)) - sum(additionsOf(o, log).map(({ n }) => n));
/** The copies that would be here without the undone changes: those of an addition undone since would never have come. */
const alive = (o: Left, log: Entry[]) => oldOf(o, log) + sum(additionsOf(o, log).map(({ e, n }) => (counts(e) ? n : 0)));

/** What is left of `o` when `n` of its copies are back: the old ones first, then those of the earliest additions. */
function without<Copies extends Left>(o: Copies, n: number, log: Entry[]): Copies {
  const old = oldOf(o, log);
  const left: Copies = { ...o, old: Math.max(0, old - n), from: {} };
  n -= old - left.old;
  for (const { e, n: had } of additionsOf(o, log)) {
    if (!counts(e)) continue;
    const back = Math.min(n, had);
    if (had > back) left.from[e.changeId] = had - back;
    n -= back;
  }
  return left;
}
const some = (o: Left) => o.old > 0 || Object.keys(o.from).length > 0;

// ---------- the changes ----------

/** Takes copies out, `asked` by record, and gives what to save. `heirs` is false for an undo, which gives every record its own moment. */
export async function takeCopies(trx: Trx, collection: string, asked: Map<string, number>, log: Entry[], heirs = true): Promise<Moves> {
  const rows = await inside(trx, collection);
  const was = await positions(trx, collection);
  const leave = rows.map((r) => ({ ...r, take: Math.min(asked.get(r.h) ?? 0, r.n) })).filter((r) => r.take > 0);
  if (leave.length === 0) return {};
  const out = leave.map((r): Left => ({ h: r.h, v: r.v, at: r.at, ...whose(log, r.h, r.take) }));
  const keep = leave.filter((r) => r.take < r.n);
  const gone = new Set(leave.filter((r) => r.take === r.n).map((r) => r.h));
  // When the oldest record of a version leaves and another one stays, that one takes its moment. Otherwise the version would change its turn.
  const inherit: { h: string; own: string; took: string }[] = [];
  if (heirs) for (const kinds of Map.groupBy(rows, (r) => r.v).values()) {
    const stays = kinds.find((r) => !gone.has(r.h));
    if (gone.has(kinds[0]!.h) && stays && stays.us > kinds[0]!.us) inherit.push({ h: stays.h, own: stays.at, took: kinds[0]!.at });
  }
  if (keep.length > 0)
    await sql`UPDATE portfolio.collection_item i SET quantity = i.quantity - k.take FROM jsonb_to_recordset(${JSON.stringify(keep)}::jsonb) AS k (h bigint, take int)
               WHERE i.collection_id = ${collection} AND i.holding_id = k.h`.execute(trx);
  if (gone.size > 0) await sql`DELETE FROM portfolio.collection_item WHERE collection_id = ${collection} AND holding_id = ANY (${[...gone]}::bigint[])`.execute(trx);
  if (inherit.length > 0)
    await sql`UPDATE portfolio.collection_item i SET added_at = m.took FROM jsonb_to_recordset(${JSON.stringify(inherit)}::jsonb) AS m (h bigint, took timestamptz)
               WHERE i.collection_id = ${collection} AND i.holding_id = m.h`.execute(trx);
  const pockets = changedPockets(was, await positions(trx, collection)); // the database empties the pocket of a version that has left
  return { out, ...(pockets.length > 0 && { pockets }), ...(inherit.length > 0 && { inherit }) };
}

/** Puts copies in, each new version in a new pocket, and gives what to save. `turns` is an order of its own, by record: the cards come in one microsecond apart. */
export async function putCopies(trx: Trx, collection: string, cards: { h: string; n: number }[], options: { counter?: boolean; turns?: Map<string, number> } = {}) {
  const was = await positions(trx, collection);
  const list = JSON.stringify(cards.map((card) => ({ ...card, turn: options.turns?.get(card.h) ?? null })));
  // All the cards of one call have the same moment, so their pockets follow the numbers. For a custom set they follow its list.
  await sql`
    INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity, added_at)
    SELECT ${collection}, x.h, x.n, (SELECT clock_timestamp()) + (rank() OVER (ORDER BY x.turn, l.position, l.printing_id) - 1) * interval '1 microsecond'
      FROM jsonb_to_recordset(${list}::jsonb) AS x (h bigint, n int, turn int)
      JOIN portfolio.holding h ON h.holding_id = x.h JOIN catalog.printing_variant v USING (variant_id) JOIN portfolio.collection c ON c.collection_id = ${collection}
      LEFT JOIN portfolio.custom_set_card l ON l.custom_set_id = c.custom_set_id AND l.printing_id = v.printing_id
    ON CONFLICT (collection_id, holding_id) DO UPDATE SET quantity = collection_item.quantity + excluded.quantity`.execute(trx);
  await givePockets(trx, collection);
  const pockets = changedPockets(was, await positions(trx, collection));
  const moves: Moves = { in: cards.map(({ h, n }) => ({ h, n })), ...(options.counter && { counter: true as const }), ...(pockets.length > 0 && { pockets }) };
  return { moves, fresh: new Set(pockets.map((p) => p.v)) };
}

// ---------- the limits ----------

export async function goalOf(trx: Trx, collection: string): Promise<Goal> {
  const { rows } = await sql<Goal>`
    SELECT game_id::text AS game, followed_set_id::text AS set, custom_set_id::text AS custom FROM portfolio.collection WHERE collection_id = ${collection}`.execute(trx);
  return rows[0]!;
}
export const sameGoal = (a: Goal, b: Goal) => a.game === b.game && a.set === b.set && a.custom === b.custom;

/** The limits that a collection should have: those before the first change of the log, then the ones of the changes that count. A set that is gone is none. */
export async function wantedGoal(trx: Trx, log: Entry[], now: Goal): Promise<Goal> {
  const steps = log.filter((e) => e.moves.goal);
  if (steps.length === 0) return now;
  const goal = steps.findLast(counts)?.moves.goal![1] ?? steps[0]!.moves.goal![0];
  const { rows } = await sql<Goal>`
    SELECT ${goal.game}::text AS game, (SELECT set_id::text FROM catalog.card_set WHERE set_id = ${goal.set}) AS set,
           (SELECT custom_set_id::text FROM portfolio.custom_set WHERE custom_set_id = ${goal.custom}) AS custom`.execute(trx);
  return rows[0]!;
}

/** The records, among some, that these limits do not take. */
export async function refusedBy(trx: Trx, { game, set, custom }: Goal, records: string[]): Promise<Set<string>> {
  if (records.length === 0) return new Set();
  const { rows } = await sql<{ h: string }>`
    SELECT h.holding_id::text AS h FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
     WHERE h.holding_id = ANY (${records}::bigint[])
       AND NOT ((${game}::smallint IS NULL OR p.game_id = ${game}::smallint) AND (${set}::bigint IS NULL OR p.set_id = ${set}::bigint)
            AND (${custom}::bigint IS NULL OR EXISTS (SELECT 1 FROM portfolio.custom_set_card l WHERE l.custom_set_id = ${custom}::bigint AND l.printing_id = p.printing_id)))`.execute(trx);
  return new Set(rows.map(({ h }) => h));
}
/** Why these records are refused: the last change that counts among those with `goal`, and with a custom set also the one that took the card off its list. */
async function whyRefused(trx: Trx, userId: string, log: Entry[], { custom }: Goal, records: string[]): Promise<Map<string, string[]>> {
  if (records.length === 0) return new Map();
  const limits = log.findLast((e) => e.moves.goal && counts(e));
  const { rows } = await sql<{ h: string; changeId: string }>`
    SELECT DISTINCT ON (h.holding_id) h.holding_id::text AS h, m.change_id AS "changeId"
      FROM portfolio.change m CROSS JOIN LATERAL jsonb_array_elements_text(nullif(m.before -> 'cards', 'null')) AS c (printing)
      JOIN catalog.printing_variant v ON v.printing_id = c.printing::bigint JOIN portfolio.holding h USING (variant_id)
     WHERE m.user_id = ${userId} AND m.operation = 'customSets.update' AND m.undone_at IS NULL AND m.before ->> 'customSetId' = ${custom}
       AND h.holding_id = ANY (${records}::bigint[])
     ORDER BY h.holding_id, m.made_at DESC`.execute(trx);
  const lists = new Map(rows.map((r) => [r.h, r.changeId]));
  return new Map(records.map((h) => [h, [limits?.changeId, lists.get(h)].filter((id) => id !== undefined)]));
}
const writeGoal = (trx: Trx, collection: string, { game, set, custom }: Goal) =>
  sql`UPDATE portfolio.collection SET game_id = ${game}, followed_set_id = ${set}, custom_set_id = ${custom} WHERE collection_id = ${collection}`.execute(trx);

// ---------- the undo of a change ----------

/** For the notes: copies used elsewhere, copies that wait, copies that the old limits do not take, copies in another pocket than theirs. */
export type Outcome = { used: number; waits: number; sentBack: number; taken: number; goal: Goal };

/** The copies that `limits` do not take leave, and wait, written in the change that is taken back. Says how many of them would be here without the undone changes. */
async function sendAway(trx: Trx, userId: string, collection: string, log: Entry[], change: Entry, refused: Map<string, number>, limits: Goal): Promise<number> {
  const { out = [] } = await takeCopies(trx, collection, refused, log);
  const why = await whyRefused(trx, userId, log, limits, out.map((o) => o.h));
  if (out.length > 0) change.moves.sent = [...(change.moves.sent ?? []), ...out.map((o) => ({ ...o, by: why.get(o.h)!, since: change.undone! }))];
  return sum(out.map((o) => alive(o, log)));
}

/** The pockets of the versions that an undo has emptied, when no change of the log names them. Without them the undos that come do not know where those cards were. */
function rememberPockets(log: Entry[], change: Entry, before: Map<string, number>, after: Map<string, number>) {
  const named = new Set(log.flatMap((e) => e.moves.pockets ?? []).map((p) => p.v));
  const lost = [...before].filter(([v]) => !after.has(v) && !named.has(v)).map(([v, was]) => ({ v, was, now: null }));
  if (lost.length > 0) change.moves.pockets = [...(change.moves.pockets ?? []), ...lost];
}

/** Takes a change back in one collection, without its name, colour, description and place. The change is already marked as undone. */
export async function takeBack(trx: Trx, userId: string, changeId: string, collection: string): Promise<Outcome> {
  const log = await logOf(trx, userId, collection);
  const change = log.find((e) => e.changeId === changeId)!;
  const later = log.filter((e) => e.made > change.made);
  const edited = new Set([change]);
  const pocketsBefore = await positions(trx, collection);
  const outcome: Outcome = { used: 0, waits: 0, sentBack: 0, taken: 0, goal: await goalOf(trx, collection) };
  const back = new Map<string, number>(); // copies that come back, by version

  /** Copies that had left at `since` are inside again. What has come in later has a newer moment, so also in the changes made since then the own moment of the record is theirs. */
  const older = (o: Left, since: number) => {
    for (const e of log) if (e.made > since) for (const i of rowsOf(e.moves.inherit, o.h)) if (o.at < i.own) { i.own = o.at; edited.add(e); }
  };
  const come = new Map<string, { n: number; at: string }>(); // by record: they go in together, with one statement
  const free = new Map<string, number>();
  /** As many of the `n` copies of `o` as are free come back, with their old moment. Says how many. */
  const comeBack = (o: Left, n: number, since: number) => {
    const comes = Math.min(n, free.get(o.h) ?? 0);
    if (comes === 0) return 0;
    free.set(o.h, free.get(o.h)! - comes);
    const other = come.get(o.h);
    come.set(o.h, { n: comes + (other?.n ?? 0), at: other && other.at < o.at ? other.at : o.at });
    back.set(o.v, (back.get(o.v) ?? 0) + comes);
    older(o, since);
    return comes;
  };
  const goIn = async () => {
    if (come.size > 0)
      await sql`INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity, added_at)
        SELECT ${collection}, x.h, x.n, x.at FROM jsonb_to_recordset(${JSON.stringify([...come].map(([h, c]) => ({ h, ...c })))}::jsonb) AS x (h bigint, n int, at timestamptz)
        ON CONFLICT (collection_id, holding_id) DO UPDATE SET quantity = collection_item.quantity + excluded.quantity, added_at = least(collection_item.added_at, excluded.added_at)`.execute(trx);
    come.clear();
  };

  // 1. The limits. The copies that they do not take leave first, and wait
  const wanted = await wantedGoal(trx, log, outcome.goal);
  if (!sameGoal(wanted, outcome.goal)) {
    const rows = await inside(trx, collection);
    const refused = await refusedBy(trx, wanted, rows.map((r) => r.h));
    outcome.sentBack = await sendAway(trx, userId, collection, log, change, new Map(rows.filter((r) => refused.has(r.h)).map((r) => [r.h, r.n])), wanted);
    await writeGoal(trx, collection, wanted);
    outcome.goal = wanted;
  }

  const candidates = [...log.flatMap((e) => e.moves.sent ?? []).filter((o) => o.by.includes(changeId)), ...(change.moves.out ?? [])].map((o) => o.h);
  if (candidates.length > 0)
    for (const { h, n } of (await sql<{ h: string; n: number }>`SELECT holding_id::text AS h, quantity - allocated AS n FROM portfolio.holding WHERE holding_id = ANY (${candidates}::bigint[])`.execute(trx)).rows) free.set(h, n);

  // 2. The copies that waited for this change come back, or wait for the ones that refuse them now
  for (const e of log) {
    const mine = (e.moves.sent ?? []).filter((o) => o.by.includes(changeId)).map((o) => o.h);
    if (mine.length === 0) continue;
    const refused = await refusedBy(trx, wanted, mine);
    const why = await whyRefused(trx, userId, log, wanted, [...refused]);
    const wait: Waiting[] = [];
    for (const o of e.moves.sent!) {
      if (!o.by.includes(changeId)) wait.push(o);
      else if (refused.has(o.h)) wait.push({ ...o, by: why.get(o.h)! });
      else {
        const left = without(o, comeBack(o, alive(o, log), o.since), log);
        if (some(left)) wait.push(left); // used elsewhere: the note of before has already said it
      }
    }
    e.moves.sent = wait;
    edited.add(e);
  }
  await goIn();

  // 3. An addition takes out what it still has, and nothing else
  if (change.moves.in) {
    const before = await inside(trx, collection);
    await takeCopies(trx, collection, new Map(change.moves.in.map(({ h }) => [h, stillHas(log, change, h)])), log, false);
    const here = new Set((await inside(trx, collection)).map((r) => r.h));
    const left = new Set(before.map((r) => r.h).filter((h) => !here.has(h)));
    for (const e of later) if (e.moves.inherit?.some((i) => left.has(i.h))) { e.moves.inherit = e.moves.inherit.filter((i) => !left.has(i.h)); edited.add(e); }
  }
  // A removal brings back its copies, without those of additions undone since
  if (change.moves.out) {
    const refused = await refusedBy(trx, outcome.goal, change.moves.out.map((o) => o.h));
    const why = await whyRefused(trx, userId, log, outcome.goal, [...refused]);
    const stay: Left[] = [];
    for (let o of change.moves.out) {
      // Somebody has corrected it by hand with the plus of the counter: those copies are already back, and belong to this removal from now on
      for (const e of later) if (e.moves.counter && counts(e)) {
        const already = Math.min(alive(o, log), stillHas(log, e, o.h));
        if (already === 0) continue;
        rowsOf(e.moves.in, o.h)[0]!.n -= already;
        edited.add(e);
        o = without(o, already, log);
        await sql`UPDATE portfolio.collection_item SET added_at = least(added_at, ${o.at}::timestamptz) WHERE collection_id = ${collection} AND holding_id = ${o.h}`.execute(trx);
        older(o, change.made);
      }
      const n = alive(o, log);
      if (n === 0) continue;
      if (refused.has(o.h)) {
        change.moves.sent = [...(change.moves.sent ?? []), { ...without(o, 0, log), by: why.get(o.h)!, since: change.made }];
        outcome.waits += n;
        continue;
      }
      const comes = comeBack(o, n, change.made);
      if (comes < n) stay.push(without(o, comes, log));
      outcome.used += n - comes;
    }
    change.moves.out = stay;
    await goIn();
  }
  // A record that had taken the moment of another one gets its own again, also where its copies have been written down since. Those that wait can be in an older change
  if (change.moves.inherit) {
    await sql`UPDATE portfolio.collection_item i SET added_at = m.own FROM jsonb_to_recordset(${JSON.stringify(change.moves.inherit)}::jsonb) AS m (h bigint, own timestamptz, took timestamptz)
               WHERE i.collection_id = ${collection} AND i.holding_id = m.h AND i.added_at = m.took`.execute(trx);
    for (const { h, own, took } of change.moves.inherit) for (const e of log) {
      const left = [...(e.made > change.made ? rowsOf(e.moves.out, h) : []), ...rowsOf(e.moves.sent, h).filter((o) => o.since > change.made)];
      for (const o of left) if (o.at === took) { o.at = own; edited.add(e); }
    }
  }

  outcome.taken = await backToPockets(trx, collection, log, change, back);

  rememberPockets(log, change, pocketsBefore, await positions(trx, collection));
  for (const e of edited) await saveMoves(trx, userId, collection, e);
  return outcome;
}

/** Gives every version the pocket that it would have without the undone changes. Answers with the copies that are in another one. */
export async function backToPockets(trx: Trx, collection: string, log: Entry[], change: Entry, back: Map<string, number>): Promise<number> {
  const rows = await inside(trx, collection);
  const now = await positions(trx, collection);
  const versions = [...new Set(rows.map((r) => r.v))];
  const mine = new Map((change.moves.pockets ?? []).map((p) => [p.v, p]));
  const live = log.filter(counts);
  const quiet = !log.some((e) => e !== change && (e.made > change.made || (e.undone ?? 0) > change.made)); // nothing has happened here since

  // How many copies of each version were there before the log
  const versionOf = new Map([...log.flatMap((e) => [...(e.moves.out ?? []), ...(e.moves.sent ?? [])]), ...rows].map(({ h, v }) => [h, v]));
  const recordsOf = Map.groupBy(versionOf.keys(), (h) => versionOf.get(h)!);
  const here = new Map(rows.map((r) => [r.h, r.n]));
  // The changes that name each version, oldest first. Following all of them for every card, one undo would take seconds after thousands of additions one by one
  const naming = new Map<string | undefined, Entry[]>();
  for (const e of log) {
    const { in: came = [], out = [], sent = [], pockets = [] } = e.moves;
    for (const v of new Set([...[...came, ...out, ...sent].map(({ h }) => versionOf.get(h)), ...pockets.map((p) => p.v)])) {
      const others = naming.get(v);
      if (others) others.push(e);
      else naming.set(v, [e]);
    }
  }

  /** Follows the changes that count: a card has its pocket while at least one copy of it is there. */
  const wanted = (v: string): { pos: number | null; placed: number } => {
    const about = naming.get(v) ?? [];
    const steps = about.filter(counts);
    const first = about.flatMap((e) => rowsOf(e.moves.pockets, v))[0];
    if (!first) return { pos: now.get(v) ?? null, placed: 0 };
    const records = recordsOf.get(v) ?? [];
    const old = (h: string) => (here.get(h) ?? 0) - sum(steps.map((e) => stillHas(about, e, h))) + sum(about.flatMap((e) => outOf(e, h)).map((o) => oldOf(o, about)));
    let copies = sum(records.map(old)), placed = 0;
    let pos = copies > 0 || steps[0] === live[0] ? first.was : null; // without copies it loses its pocket at the first change, also when that one is about other cards
    for (const e of steps) {
      copies += sum(records.map((h) => brought(e, h) - sum(rowsOf(e.moves.out, h).map((o) => alive(o, about)))));
      const p = rowsOf(e.moves.pockets, v)[0];
      if (copies <= 0) pos = null; // it has left, or without the undone changes it was never there
      else if (p?.now != null && (p.was !== null || pos === null)) [pos, placed] = [p.now, e.made]; // the pocket of a new card (rule 3) counts only for a card without one
    }
    return { pos, placed };
  };
  const wants = new Map(versions.map((v) => {
    if (!quiet) return [v, wanted(v)];
    if (mine.has(v)) return [v, { pos: mine.get(v)!.was, placed: 0 }];
    return [v, now.has(v) ? { pos: now.get(v)!, placed: 0 } : wanted(v)];
  }));

  // Two cards for one pocket: who is there already, unless it came there as a new card after the change. Then the cards that this change had moved,
  // the ones that came in later, and at the end those that come back. Among equals the last one placed
  const cameLater = (v: string, pos: number) => log.some((e) => e.made > change.made && e.moves.in && rowsOf(e.moves.pockets, v).some((p) => p.was === null && p.now === pos));
  const turn = (v: string, pos: number) => {
    if (now.get(v) === pos && !cameLater(v, pos)) return 0;
    if (mine.get(v)?.was != null && mine.get(v)?.now != null) return 1;
    return now.has(v) ? 2 : 3;
  };
  const goes = new Map<string, number>();
  const taken = new Set<number>();
  const losers: string[] = [];
  for (const [pos, who] of Map.groupBy(versions.filter((v) => wants.get(v)!.pos !== null), (v) => wants.get(v)!.pos!)) {
    who.sort((a, b) => turn(a, pos) - turn(b, pos) || wants.get(b)!.placed - wants.get(a)!.placed);
    goes.set(who[0]!, pos);
    taken.add(pos);
    losers.push(...who.slice(1));
  }
  // Who loses goes where it was before the change, or stays where it is. Without either it goes after the last card, with `givePockets`
  for (const v of [...losers, ...versions.filter((v) => wants.get(v)!.pos === null)]) {
    const pos = [mine.get(v)?.was, now.get(v)].find((p) => p != null && !taken.has(p));
    if (pos != null) { goes.set(v, pos); taken.add(pos); }
  }

  const leave = versions.filter((v) => now.has(v) && goes.get(v) !== now.get(v));
  if (leave.length > 0) await sql`DELETE FROM portfolio.binder_pocket WHERE collection_id = ${collection} AND variant_id = ANY (${leave}::bigint[])`.execute(trx);
  const enter = [...goes].filter(([v, pos]) => now.get(v) !== pos).map(([v, pos]) => ({ v, page: Math.floor((pos - 1) / 9) + 1, pocket: ((pos - 1) % 9) + 1 }));
  if (enter.length > 0)
    await sql`INSERT INTO portfolio.binder_pocket (collection_id, page, pocket, variant_id)
      SELECT ${collection}, x.page, x.pocket, x.v FROM jsonb_to_recordset(${JSON.stringify(enter)}::jsonb) AS x (v bigint, page int, pocket int)`.execute(trx);
  await givePockets(trx, collection);

  const end = await positions(trx, collection);
  const elsewhere = versions.filter((v) => (back.has(v) || mine.get(v)?.was != null) && wants.get(v)!.pos !== null && end.get(v) !== wants.get(v)!.pos);
  const copiesOf = Map.groupBy(rows, (r) => r.v);
  return sum(elsewhere.map((v) => back.get(v) ?? sum(copiesOf.get(v)!.map((r) => r.n))));
}

// ---------- custom sets (WU-48) ----------

/** The copies whose card is not in this list, by collection, in all those that complete the set: for the question before a new list, and for the undo. */
export async function outsideList(trx: Trx, userId: string, customSet: string, cards: string[]): Promise<Map<string, Map<string, number>>> {
  const { rows } = await sql<{ collection: string; h: string; n: number }>`
    SELECT i.collection_id::text AS collection, i.holding_id::text AS h, i.quantity AS n
      FROM portfolio.collection k JOIN portfolio.collection_item i USING (collection_id) JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id)
     WHERE k.user_id = ${userId} AND k.custom_set_id = ${customSet} AND v.printing_id <> ALL (${cards}::bigint[]) ORDER BY k.created_at, i.collection_id, i.added_at, i.holding_id`.execute(trx);
  return new Map([...Map.groupBy(rows, (r) => r.collection)].map(([collection, list]) => [collection, new Map(list.map((r) => [r.h, r.n]))]));
}

/** Before the undo of a list writes the old one: the copies that only the new list takes leave, and wait. Then `takeBack` for each of the `collections`, which are those
 *  of the change, those that complete the set now, and those with copies that wait for it. */
export async function makeRoom(trx: Trx, userId: string, changeId: string, customSet: string, cards: string[]): Promise<{ sentBack: number; collections: string[] }> {
  const { rows } = await sql<{ id: string }>`
    WITH mine AS (SELECT collection_id, custom_set_id, created_at FROM portfolio.collection WHERE user_id = ${userId})
    , wait AS (SELECT DISTINCT k.id FROM portfolio.change m CROSS JOIN LATERAL jsonb_each(m.before -> 'moves') AS k (id, moves) CROSS JOIN LATERAL jsonb_array_elements(k.moves -> 'sent') AS o
                WHERE m.user_id = ${userId} AND o -> 'by' ? ${changeId})
    , put AS (UPDATE portfolio.change m SET before = jsonb_set(m.before, '{moves}', (SELECT coalesce(jsonb_object_agg(k.collection_id::text, '{}'::jsonb), '{}') FROM mine k WHERE k.custom_set_id = ${customSet} OR k.collection_id::text IN (SELECT id FROM wait)) || (m.before -> 'moves'))
               WHERE m.user_id = ${userId} AND m.change_id = ${changeId} RETURNING m.before -> 'moves' AS moves)
    SELECT k.collection_id::text AS id FROM mine k, put WHERE put.moves ? k.collection_id::text ORDER BY k.created_at, k.collection_id`.execute(trx);
  let sentBack = 0;
  for (const [collection, refused] of await outsideList(trx, userId, customSet, cards)) {
    const log = await logOf(trx, userId, collection);
    const change = log.find((e) => e.changeId === changeId)!;
    const before = await positions(trx, collection);
    sentBack += await sendAway(trx, userId, collection, log, change, refused, await goalOf(trx, collection));
    rememberPockets(log, change, before, await positions(trx, collection));
    await saveMoves(trx, userId, collection, change);
  }
  return { sentBack, collections: rows.map((r) => r.id) };
}

/** After a deleted set is there again: gives one collection the limits and the pockets that it would have without the deletion. False when it stays as it is,
 *  because it has made another choice since, or has a card that those limits do not take. From then on the deletion still counts for it. */
export async function linkAgain(trx: Trx, userId: string, changeId: string, collection: string): Promise<boolean> {
  const log = await logOf(trx, userId, collection);
  const change = log.find((e) => e.changeId === changeId);
  const now = await goalOf(trx, collection);
  const wanted = await wantedGoal(trx, log, now);
  const chosen = change !== undefined && log.some((e) => e.made > change.made && e.moves.goal && counts(e));
  if (!chosen && sameGoal(wanted, now) && !change) return true;
  const refused = await refusedBy(trx, wanted, (await inside(trx, collection)).map((r) => r.h));
  if (chosen || refused.size > 0) {
    await saveMoves(trx, userId, collection, { changeId, made: 0, undone: 0, moves: { goal: [wanted, now], ...change?.moves, kept: true } });
    return false;
  }
  if (!sameGoal(wanted, now)) await writeGoal(trx, collection, wanted);
  if (change) await backToPockets(trx, collection, log, change, new Map());
  return true;
}
