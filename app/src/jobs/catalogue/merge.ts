// What people own when a source joins two cards in one (04, import rule 1, and WU-08, step 9). Nothing of it is ever lost: the copies, the wishes, the
// alerts, the exclusions, the places of the custom sets and the pockets go to the card that stays.
import { canStartAgain, sql, type Reader, type Trx } from "@/server/db.ts";
import { givePockets } from "@/server/sql/pockets.ts";
import type { Context } from "../context.ts";
import type { Stats } from "../record.ts";

/** From an old printing to the one that takes its place. With a language only what is in that language goes, because the other ones are still listed. Null for all that is left. */
export type Merge = { from: string; to: string; lang: string | null };

// ---------- one person at a time ----------

/** One transaction with the lock of the app, so nothing of the person changes meanwhile. The deleted accounts count too. */
async function withPerson<T>(db: Reader, userId: string, work: (trx: Trx) => Promise<T>): Promise<T | null> {
  for (let left = 3; ; left--) {
    try {
      return await db.transaction().execute(async (trx) => {
        const { rows } = await sql`SELECT 1 FROM portfolio.app_user WHERE user_id = ${userId} FOR NO KEY UPDATE`.execute(trx);
        return rows.length === 0 ? null : work(trx); // removed for good a moment ago
      });
    } catch (error) {
      if (left === 0 || !canStartAgain(error)) throw error;
    }
  }
}

/**
 * A person whose transaction fails does not stop the others. At the end it is an error all the same, so what comes after waits for the next run.
 * `count` has what the work answers, after its transaction is saved.
 */
async function eachPerson<T>({ db, signal }: Context, people: string[], work: (trx: Trx, userId: string) => Promise<T>, count: (done: T) => void): Promise<void> {
  const failed: unknown[] = [];
  for (const userId of people) {
    signal.throwIfAborted();
    try {
      const done = await withPerson(db, userId, (trx) => work(trx, userId));
      if (done !== null) count(done);
    } catch (error) {
      failed.push(error);
    }
  }
  signal.throwIfAborted();
  if (failed.length > 0) throw new Error(`the cards of ${failed.length} of ${people.length} people could not be moved: ${String(failed[0])}`, { cause: failed[0] });
}

// ---------- the merges ----------

/** What happened to one person. */
type Done = { copies: number; joined: number; wishes: number; alerts: number; exclusions: number; setFree: number; customSets: Set<string>; versions: string[] };

/**
 * Does the merges for everybody who has something to move, and counts them in `stats`. Call it before the ids of the source lead to the new printings:
 * when it stops halfway the next run finds the same merges again, and who is already done has nothing left to move.
 */
export async function moveCards(context: Context, merges: Merge[], stats: Stats): Promise<void> {
  const all = { people_moved: 0, copies_moved: 0, holdings_joined: 0, wishes_moved: 0, alerts_moved: 0, exclusions_moved: 0, copies_set_free: 0, custom_sets_changed: 0 };
  const versions = new Set<string>();
  const add = () => Object.assign(stats, all, { versions_added: [...versions] });
  add();
  const mine = await peopleOf(context.db, merges);
  await eachPerson(context, [...mine.keys()], async (trx, userId) => {
    const done: Done = { copies: 0, joined: 0, wishes: 0, alerts: 0, exclusions: 0, setFree: 0, customSets: new Set(), versions: [] };
    for (const at of mine.get(userId)!) await move(trx, userId, merges[at]!, done);
    // Only now: between a language and the next one, a card that moves in all of them would lose its pocket.
    await pocketsFor(trx, userId, mine.get(userId)!.map((at) => merges[at]!.to));
    return done;
  }, (done) => {
    all.people_moved++;
    all.copies_moved += done.copies;
    all.holdings_joined += done.joined;
    all.wishes_moved += done.wishes;
    all.alerts_moved += done.alerts;
    all.exclusions_moved += done.exclusions;
    all.copies_set_free += done.setFree;
    all.custom_sets_changed += done.customSets.size;
    for (const version of done.versions) versions.add(version);
    add();
  });
  await changesFollow(context, merges.filter(({ lang }) => lang === null)); // the last thing, because `move` adds the versions that are missing
}

/** Who has something that a merge moves, with the places of those merges in the list. */
async function peopleOf(db: Reader, merges: Merge[]): Promise<Map<string, number[]>> {
  const { rows } = await sql<{ userId: string; mine: number[] }>`
    SELECT x.user_id::text AS "userId", array_agg(DISTINCT m.at::int - 1 ORDER BY m.at::int - 1) AS mine
      FROM unnest(${merges.map(({ from }) => from)}::bigint[], ${merges.map(({ lang }) => lang)}::text[]) WITH ORDINALITY AS m (printing_id, lang, at)
     CROSS JOIN LATERAL (
       SELECT h.user_id FROM catalog.printing_variant v JOIN portfolio.holding h USING (variant_id) WHERE v.printing_id = m.printing_id AND (m.lang IS NULL OR h.lang_code = m.lang)
       UNION ALL SELECT w.user_id FROM portfolio.wishlist_item w WHERE w.printing_id = m.printing_id AND (m.lang IS NULL OR w.lang_code = m.lang)
       UNION ALL SELECT a.user_id FROM catalog.printing_variant v JOIN portfolio.price_alert a USING (variant_id) WHERE v.printing_id = m.printing_id AND m.lang IS NULL
       UNION ALL SELECT e.user_id FROM catalog.printing_variant v JOIN portfolio.trade_exclusion e USING (variant_id) WHERE v.printing_id = m.printing_id AND m.lang IS NULL
       UNION ALL SELECT s.user_id FROM portfolio.custom_set_card l JOIN portfolio.custom_set s USING (custom_set_id) WHERE l.printing_id = m.printing_id AND m.lang IS NULL) x
     GROUP BY x.user_id ORDER BY x.user_id`.execute(db);
  return new Map(rows.map(({ userId, mine }) => [userId, mine]));
}

/** Each version of the old printing (`old`) and the same one of the new printing (`new`). */
const twins = ({ from, to }: Merge) => sql`(
  SELECT a.variant_id AS old, b.variant_id AS new FROM catalog.printing_variant a JOIN catalog.printing_variant b USING (finish, edition, detail, size)
   WHERE a.printing_id = ${from} AND b.printing_id = ${to})`;

async function move(trx: Trx, userId: string, merge: Merge, done: Done): Promise<void> {
  const { from, to, lang } = merge;
  await addVersions(trx, userId, merge, done);
  const { rows: holdings } = await sql<{ id: string; variantId: string; copies: number; moves: boolean }>`
    SELECT h.holding_id::text AS id, t.new::text AS "variantId", h.quantity AS copies, ${lang}::text IS NULL OR h.lang_code = ${lang} AS moves
      FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) LEFT JOIN ${twins(merge)} t ON t.old = h.variant_id
     WHERE h.user_id = ${userId} AND v.printing_id = ${from} ORDER BY h.holding_id`.execute(trx);
  const moving = holdings.filter(({ moves }) => moves);
  const ids = moving.map(({ id }) => id);

  const customSets = await customSetsToChange(trx, userId, merge, holdings);
  // With the new card in the list, and out of the collections that complete another set, the database accepts the move.
  await sql`
    INSERT INTO portfolio.custom_set_card (custom_set_id, printing_id, position)
    SELECT custom_set_id, ${to}, position FROM portfolio.custom_set_card WHERE printing_id = ${from} AND custom_set_id = ANY (${customSets}::bigint[])
    ON CONFLICT DO NOTHING`.execute(trx);
  const { rows: out } = await sql<{ copies: number }>`
    DELETE FROM portfolio.collection_item i USING portfolio.collection c
     WHERE i.holding_id = ANY (${ids}::bigint[]) AND c.collection_id = i.collection_id AND c.followed_set_id <> (SELECT set_id FROM catalog.printing WHERE printing_id = ${to})
    RETURNING i.quantity AS copies`.execute(trx);
  for (const { copies } of out) done.setFree += copies;

  for (const { id, variantId, copies } of moving) {
    if (await moveHolding(trx, userId, id, variantId)) done.joined++;
    done.copies += copies;
  }
  await sql`
    DELETE FROM portfolio.custom_set_card l
     WHERE l.printing_id = ${from} AND l.custom_set_id = ANY (${customSets}::bigint[])
       AND NOT EXISTS (SELECT 1 FROM portfolio.collection c JOIN portfolio.collection_item USING (collection_id) JOIN portfolio.holding USING (holding_id)
                         JOIN catalog.printing_variant v USING (variant_id) WHERE c.custom_set_id = l.custom_set_id AND v.printing_id = l.printing_id)`.execute(trx);
  for (const id of customSets) done.customSets.add(id);

  const { numAffectedRows: wishes } = await sql`
    UPDATE portfolio.wishlist_item w SET printing_id = ${to}, variant_id = (SELECT new FROM ${twins(merge)} t WHERE t.old = w.variant_id)
     WHERE w.user_id = ${userId} AND w.printing_id = ${from} AND (${lang}::text IS NULL OR w.lang_code = ${lang})`.execute(trx);
  done.wishes += Number(wishes ?? 0);
  if (lang === null) await moveAlertsAndExclusions(trx, userId, merge, done);
}

/** The versions that the person has and that the source does not list on the new card. `is_manual` keeps them, without a price, until it does. */
async function addVersions(trx: Trx, userId: string, { from, to, lang }: Merge, done: Done) {
  const { rows } = await sql<{ name: string }>`
    INSERT INTO catalog.printing_variant AS n (printing_id, finish, edition, detail, size, is_manual)
    SELECT ${to}, v.finish, v.edition, v.detail, v.size, true FROM catalog.printing_variant v
     WHERE v.printing_id = ${from} AND (
           EXISTS (SELECT 1 FROM portfolio.holding h WHERE h.variant_id = v.variant_id AND h.user_id = ${userId} AND (${lang}::text IS NULL OR h.lang_code = ${lang}))
        OR EXISTS (SELECT 1 FROM portfolio.wishlist_item w WHERE w.variant_id = v.variant_id AND w.user_id = ${userId} AND (${lang}::text IS NULL OR w.lang_code = ${lang}))
        OR ${lang}::text IS NULL AND EXISTS (SELECT 1 FROM portfolio.price_alert a WHERE a.variant_id = v.variant_id AND a.user_id = ${userId})
        OR ${lang}::text IS NULL AND EXISTS (SELECT 1 FROM portfolio.trade_exclusion e WHERE e.variant_id = v.variant_id AND e.user_id = ${userId}))
    ON CONFLICT DO NOTHING
    RETURNING (SELECT concat_ws(' ', s.code, p.collector_number, n.finish, nullif(n.edition, 'none'), nullif(n.detail, ''), nullif(n.size, 'standard'))
                 FROM catalog.printing p JOIN catalog.card_set s USING (set_id) WHERE p.printing_id = n.printing_id) AS name`.execute(trx);
  done.versions.push(...rows.map(({ name }) => name));
}

/**
 * The custom sets of the person where the new card takes the place of the old one: all those with the old card when no copy of it stays. When copies in another
 * language stay, only those that a collection completes with the copies that move: the others are still filled. Without copies, only when the old card is not listed any more.
 */
async function customSetsToChange(trx: Trx, userId: string, { from, lang }: Merge, holdings: { id: string; copies: number; moves: boolean }[]): Promise<string[]> {
  const moving = holdings.filter(({ copies, moves }) => moves && copies > 0).map(({ id }) => id);
  if (lang !== null && moving.length === 0) return [];
  const some = lang !== null && holdings.some(({ copies, moves }) => !moves && copies > 0);
  const { rows } = await sql<{ id: string }>`
    SELECT s.custom_set_id::text AS id FROM portfolio.custom_set s JOIN portfolio.custom_set_card l USING (custom_set_id)
     WHERE s.user_id = ${userId} AND l.printing_id = ${from}
       AND (NOT ${some}::boolean OR EXISTS (SELECT 1 FROM portfolio.collection c JOIN portfolio.collection_item i USING (collection_id)
                                             WHERE c.custom_set_id = s.custom_set_id AND i.holding_id = ANY (${moving}::bigint[])))`.execute(trx);
  return rows.map(({ id }) => id);
}

/** Gives a record its new version. When the person already has a record of that version, language and condition the two are joined, and the answer is true. */
async function moveHolding(trx: Trx, userId: string, old: string, variantId: string): Promise<boolean> {
  const { rows: [other] } = await sql<{ id: string }>`
    SELECT n.holding_id::text AS id FROM portfolio.holding o JOIN portfolio.holding n USING (user_id, lang_code, condition_code)
     WHERE o.holding_id = ${old} AND n.variant_id = ${variantId} AND (n.grading_company, n.grade) IS NOT DISTINCT FROM (o.grading_company, o.grade)`.execute(trx);
  if (!other) {
    await sql`UPDATE portfolio.holding SET variant_id = ${variantId} WHERE holding_id = ${old}`.execute(trx);
    return false;
  }
  // A movement cannot change record. One statement in their order, or a sale could come before the copies that cover it. The old `created_at` too, or an old
  // card would become the last one added.
  await sql`
    INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency, note, import_batch_id, created_at)
    SELECT ${other.id}, delta, kind, occurred_on, unit_price, currency, note, import_batch_id, created_at FROM portfolio.movement WHERE holding_id = ${old} ORDER BY movement_id`.execute(trx);
  await sql`
    UPDATE portfolio.collection_item n SET quantity = n.quantity + o.quantity, added_at = least(n.added_at, o.added_at) FROM portfolio.collection_item o
     WHERE o.holding_id = ${old} AND n.holding_id = ${other.id} AND n.collection_id = o.collection_id`.execute(trx);
  await sql`
    DELETE FROM portfolio.collection_item o USING portfolio.collection_item n WHERE o.holding_id = ${old} AND n.holding_id = ${other.id} AND n.collection_id = o.collection_id`.execute(trx);
  await sql`UPDATE portfolio.collection_item SET holding_id = ${other.id} WHERE holding_id = ${old}`.execute(trx); // its pocket follows
  await sql`UPDATE portfolio.holding_photo SET holding_id = ${other.id} WHERE holding_id = ${old}`.execute(trx);
  await sql`
    UPDATE portfolio.holding n SET place_id = o.place_id, place_note = o.place_note FROM portfolio.holding o
     WHERE n.holding_id = ${other.id} AND o.holding_id = ${old} AND n.place_id IS NULL AND n.place_note IS NULL`.execute(trx); // the note of a place says nothing of another one
  await sql`DELETE FROM portfolio.holding WHERE holding_id = ${old}`.execute(trx); // the last thing, because its rows in the collections go with it
  await renameInChanges(trx, userId, "h|holding_id", old, other.id);
  return true;
}

/** Who already has the same alert, or the same exclusion, on the new version keeps that one. */
async function moveAlertsAndExclusions(trx: Trx, userId: string, merge: Merge, done: Done) {
  const { numAffectedRows: alerts } = await sql`
    UPDATE portfolio.price_alert a SET variant_id = t.new FROM ${twins(merge)} t
     WHERE a.user_id = ${userId} AND a.variant_id = t.old
       AND NOT EXISTS (SELECT 1 FROM portfolio.price_alert b WHERE b.user_id = a.user_id AND b.variant_id = t.new AND b.direction = a.direction)`.execute(trx);
  const { numAffectedRows: exclusions } = await sql`
    INSERT INTO portfolio.trade_exclusion (user_id, variant_id) SELECT e.user_id, t.new FROM portfolio.trade_exclusion e JOIN ${twins(merge)} t ON t.old = e.variant_id WHERE e.user_id = ${userId}
    ON CONFLICT DO NOTHING`.execute(trx);
  for (const table of ["price_alert", "trade_exclusion"]) {
    await sql`DELETE FROM ${sql.table(`portfolio.${table}`)} WHERE user_id = ${userId} AND variant_id IN (SELECT old FROM ${twins(merge)} t)`.execute(trx);
  }
  done.alerts += Number(alerts ?? 0);
  done.exclusions += Number(exclusions ?? 0);
}

async function pocketsFor(trx: Trx, userId: string, printings: string[]) {
  const { rows } = await sql<{ id: string }>`
    SELECT DISTINCT i.collection_id::text AS id FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id)
     WHERE h.user_id = ${userId} AND v.printing_id = ANY (${printings}::bigint[]) ORDER BY 1`.execute(trx);
  for (const { id } of rows) await givePockets(trx, id);
}

// ---------- what can still be taken back ----------

/**
 * Another id for a thing in what the changes of a person keep, whatever their shape. In the text of a jsonb a key is always `"key": `, and what somebody has typed
 * cannot look like one, because there the quotes have a backslash.
 */
async function renameInChanges(trx: Trx, userId: string, keys: string, old: string, now: string) {
  const named = `("(?:${keys})": "?)${old}\\y`;
  await sql`
    UPDATE portfolio.change SET before = regexp_replace(before::text, ${named}, ${`\\1${now}`}, 'g')::jsonb
     WHERE user_id = ${userId} AND before::text ~ ${named}`.execute(trx);
}

/**
 * The changes that name the old card name the new one, or an undo would bring back a wish, an alert or a list with a card that no source lists any more. For everybody,
 * because who has taken away the only wish for it has nothing else to move.
 */
async function changesFollow(context: Context, merges: Merge[]) {
  if (merges.length === 0) return;
  const { rows: people } = await sql<{ id: string }>`SELECT DISTINCT user_id::text AS id FROM portfolio.change ORDER BY 1`.execute(context.db);
  await eachPerson(context, people.map(({ id }) => id), async (trx, userId) => {
    for (const merge of merges) {
      const { from, to } = merge;
      await renameInChanges(trx, userId, "printing_id", from, to);
      const { rows: versions } = await sql<{ old: string; new: string }>`SELECT old::text, new::text FROM ${twins(merge)} t`.execute(trx);
      for (const version of versions) await renameInChanges(trx, userId, "v|variant_id|variantId", version.old, version.new);
      // The list of a custom set. One that has both cards loses a place, as in `move`
      await sql`
        UPDATE portfolio.change c SET before = jsonb_set(before, '{cards}', (
               SELECT jsonb_agg(CASE l.card WHEN ${from} THEN ${to} ELSE l.card END ORDER BY l.at) FROM jsonb_array_elements_text(c.before -> 'cards') WITH ORDINALITY AS l (card, at)
                WHERE l.card <> ${from} OR NOT c.before -> 'cards' ? ${to}))
         WHERE c.user_id = ${userId} AND c.before -> 'cards' ? ${from}`.execute(trx);
    }
  }, () => {});
}

// ---------- a card that has changed set ----------

const OUTSIDE = sql`
  portfolio.collection_item i JOIN portfolio.collection c USING (collection_id) JOIN portfolio.holding h USING (holding_id)
  JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)`;

/**
 * After a source has given a card to another set, the collections that complete the old one cannot keep it: its copies become free. Run it at the end of every
 * import that can move cards, also when this one has moved none: the one before can have stopped here.
 */
export async function takeOutOfOtherSets(context: Context, stats: Stats): Promise<void> {
  const isOutside = sql`p.set_id <> c.followed_set_id`;
  const { rows: people } = await sql<{ id: string }>`SELECT DISTINCT c.user_id::text AS id FROM ${OUTSIDE} WHERE ${isOutside} ORDER BY 1`.execute(context.db);
  let free = Number(stats.copies_set_free ?? 0);
  stats.copies_set_free = free;
  await eachPerson(context, people.map(({ id }) => id), async (trx, userId) => {
    const { rows } = await sql<{ copies: number }>`
      DELETE FROM portfolio.collection_item x USING (SELECT i.collection_id, i.holding_id FROM ${OUTSIDE} WHERE ${isOutside} AND c.user_id = ${userId}) o
       WHERE x.collection_id = o.collection_id AND x.holding_id = o.holding_id RETURNING x.quantity AS copies`.execute(trx);
    return rows;
  }, (rows) => {
    for (const { copies } of rows) free += copies;
    stats.copies_set_free = free;
  });
}
