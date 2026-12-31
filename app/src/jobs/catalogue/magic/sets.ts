// The expansions of Scryfall (WU-08, step 2).
import { sql, type Trx } from "@/server/db.ts";
import type { Context } from "../../context.ts";
import type { Run, Stats } from "../../record.ts";
import { gameId, rowsOf, sourceId } from "../../sql.ts";
import { save, writeRefs } from "../write.ts";
import type { SourceSet } from "./scryfall.ts";

/** `leftOut` is the number of its cards that the import leaves out. */
type SavedSet = { setId: string; slug: string; icon: string | null; leftOut: number; ids: string[] };

/** The saved set of each one that Scryfall lists: by its id, because the code can change, or by the code of a set whose own id is not listed any more. */
function findSaved(listed: SourceSet[], saved: SavedSet[]): Map<SourceSet, string> {
  const byId = new Map(saved.flatMap(({ setId, ids }) => ids.map((id) => [id, setId] as const)));
  const found = new Map<SourceSet, string>();
  for (const set of listed) if (byId.has(set.id)) found.set(set, byId.get(set.id)!);
  const taken = new Set(found.values());
  const free = new Map(saved.filter(({ setId }) => !taken.has(setId)).map(({ slug, setId }) => [slug, setId]));
  for (const set of listed) if (!found.has(set) && free.has(set.code)) found.set(set, free.get(set.code)!);
  return found;
}

/** Writes the sets that are new or have changed, never the digital ones. One that is not listed any more stays, and `stats` names it. */
export async function writeSets({ db }: Context, run: Run, sets: SourceSet[]): Promise<void> {
  const listed = sets.filter(({ digital }) => !digital);
  if (listed.length === 0) throw new Error("Scryfall lists no set");
  const stats: Stats = { sets: listed.length };
  await db.transaction().execute(async (trx) => {
    const { rows: saved } = await sql<SavedSet>`
      SELECT s.set_id::text AS "setId", s.slug, s.icon_url AS icon, coalesce((s.attributes ->> 'left_out')::int, 0) AS "leftOut", coalesce(array_agg(r.external_id) FILTER (WHERE r.external_id IS NOT NULL), '{}') AS ids
        FROM catalog.card_set s LEFT JOIN catalog.set_ref r ON r.set_id = s.set_id AND r.source_id = ${sourceId("scryfall")}
       WHERE s.game_id = ${gameId("magic")} GROUP BY s.set_id`.execute(trx);
    const ids = findSaved(listed, saved);
    await freeCodes(trx, listed, saved, ids);
    await emptyOnesThatAreGone(trx, stats, await write(trx, stats, listed, saved, ids));
  });
  Object.assign(run.stats, stats); // only now it is true
}

/** Two sets can exchange their codes, and a code can go to another set. Who has the code of somebody else first gets one of its own. */
async function freeCodes(trx: Trx, listed: SourceSet[], saved: SavedSet[], ids: Map<SourceSet, string>) {
  const owners = new Map(listed.map((set) => [set.code, ids.get(set)]));
  const inTheWay = saved.filter(({ setId, slug }) => owners.has(slug) && owners.get(slug) !== setId).map(({ setId }) => setId);
  if (inTheWay.length > 0) await sql`UPDATE catalog.card_set SET slug = slug || '-old' || set_id, updated_at = now() WHERE set_id = ANY (${inTheWay}::bigint[])`.execute(trx);
}

/** The number after the `?` of a symbol is the same for all of them and changes every week: it is not a version of the drawing. */
const drawingOf = (icon: string | null | undefined) => icon?.split("?")[0];

/** Answers with our id of each listed set. */
async function write(trx: Trx, stats: Stats, listed: SourceSet[], saved: SavedSet[], known: Map<SourceSet, string>): Promise<string[]> {
  const byId = new Map(saved.map((set) => [set.setId, set]));
  const { ids, added, changed } = await save(trx, "card_set", "magic", listed.map((set) => {
    const before = byId.get(known.get(set) ?? "");
    return {
      id: before?.setId, slug: set.code, code: set.code, name: set.name, set_type: set.set_type, series_name: set.block, released_on: set.released_at,
      card_count: Math.max(set.card_count - (before?.leftOut ?? 0), 0), card_count_official: set.printed_size,
      icon_url: before && drawingOf(before.icon) === drawingOf(set.icon_svg_uri) ? before.icon : set.icon_svg_uri,
    };
  }));
  Object.assign(stats, { sets_added: added, sets_changed: changed });
  await writeRefs(trx, "set", "scryfall", listed.map(({ id }, i) => ({ id, to: ids[i]! })));

  const byCode = new Map(listed.map(({ code }, i) => [code, ids[i]!]));
  const parents = listed.map(({ parent_set_code: parent }, i) => ({ set_id: ids[i], parent: byCode.get(parent ?? "") ?? null })); // a digital parent is not here
  await sql`
    UPDATE catalog.card_set s SET parent_set_id = n.parent, updated_at = now() FROM ${rowsOf(parents, "set_id bigint, parent bigint")}
     WHERE s.set_id = n.set_id AND s.parent_set_id IS DISTINCT FROM n.parent`.execute(trx);
  return ids;
}

/** When the cards of a set that is not listed any more are all in other sets, it counts none. Otherwise the app would take all of them for cards still to come. */
async function emptyOnesThatAreGone(trx: Trx, stats: Stats, listed: string[]) {
  await sql`
    UPDATE catalog.card_set s
       SET card_count = 0, attributes = s.attributes - 'left_out', updated_at = now()
     WHERE s.game_id = ${gameId("magic")} AND s.set_id <> ALL (${listed}::bigint[])
       AND (s.card_count <> 0 OR s.attributes ? 'left_out')
       AND NOT EXISTS (SELECT 1 FROM catalog.printing p WHERE p.set_id = s.set_id AND p.retired_on IS NULL)`.execute(trx);
  const { rows: gone } = await sql<{ code: string }>`
    SELECT code FROM catalog.card_set WHERE game_id = ${gameId("magic")} AND set_id <> ALL (${listed}::bigint[]) ORDER BY code`.execute(trx);
  stats.sets_not_listed = gone.map(({ code }) => code);
}
