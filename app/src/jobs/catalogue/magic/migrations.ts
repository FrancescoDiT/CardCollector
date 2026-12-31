// The cards that Scryfall has joined with another one or taken away (WU-08, step 9).
import { sql, type Reader } from "@/server/db.ts";
import type { Context } from "../../context.ts";
import type { Run } from "../../record.ts";
import { sourceId } from "../../sql.ts";
import { moveCards } from "../merge.ts";
import { retire, writeRefs } from "../write.ts";
import { movesOf, type Fate, type Ref } from "./leads.ts";
import type { Migration } from "./scryfall.ts";

/** The id at the end of all the merges, or null when the card has gone away. */
function endOf(id: string, next: ReadonlyMap<string, string | undefined>): string | null {
  const seen = new Set<string>();
  let last: string | undefined = id;
  while (last !== undefined && next.has(last)) {
    if (seen.has(last)) return null;
    seen.add(last);
    last = next.get(last);
  }
  return last ?? null;
}

/** All the ids of the printings to which some of these ids lead. */
const refsBeside = async (db: Reader, ids: string[]) =>
  (await sql<Ref>`
    SELECT external_id AS id, printing_id::text AS "printingId", coalesce(lang_code, 'en') AS lang FROM catalog.printing_ref
     WHERE source_id = ${sourceId("scryfall")} AND printing_id IN (SELECT printing_id FROM catalog.printing_ref WHERE source_id = ${sourceId("scryfall")} AND external_id = ANY (${ids}::text[]))
     ORDER BY printing_id, external_id`.execute(db)).rows;

export async function applyMigrations(context: Context, run: Run, list: Migration[]): Promise<void> {
  const next = new Map(list.map(({ migration_strategy: kind, old_scryfall_id: old, new_scryfall_id: id }) => [old, kind === "merge" ? id : undefined]));
  const refs = await refsBeside(context.db, [...next.keys()]);
  const ends = new Map(refs.filter(({ id }) => next.has(id)).map(({ id }) => [id, endOf(id, next)]));
  const targets = await sql<{ id: string; printingId: string }>`
    SELECT external_id AS id, printing_id::text AS "printingId" FROM catalog.printing_ref
     WHERE source_id = ${sourceId("scryfall")} AND external_id = ANY (${[...ends.values()].filter((id) => id !== null)}::text[])`.execute(context.db);
  const printingOf = new Map(targets.rows.map(({ id, printingId }) => [id, printingId]));
  // A new id that is not saved comes with the next reading of the cards, and then its merge is done. Until then the copies stay where they are.
  const fates = new Map([...ends].map(([id, end]): [string, Fate] => [id, end === null ? "gone" : printingOf.has(end) ? { to: printingOf.get(end)! } : "waits"]));

  const { merges, left } = movesOf(refs, fates);
  Object.assign(run.stats, { listed: list.length, waiting: [...fates].filter(([, fate]) => fate === "waits").map(([id]) => id) });
  await moveCards(context, merges, run.stats);

  // The last thing: until here the next run finds the same merges again.
  const leads = refs.flatMap(({ id, printingId }) => {
    const fate = fates.get(id);
    return typeof fate === "object" && fate.to !== printingId ? [{ id, to: fate.to }] : [];
  });
  const retired = await context.db.transaction().execute(async (trx) => {
    await writeRefs(trx, "printing", "scryfall", leads);
    return retire(trx, left);
  });
  Object.assign(run.stats, { ids_merged: leads.length, printings_retired: retired });
}
