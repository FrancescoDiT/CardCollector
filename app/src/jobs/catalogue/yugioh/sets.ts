import { sql, type Trx } from "@/server/db.ts";
import type { Stats } from "../../record.ts";
import { gameId } from "../../sql.ts";
import { dayOf } from "../values.ts";
import { save } from "../write.ts";
import { slugOf } from "./names.ts";
import type { Answers, SourceSet } from "./ygoprodeck.ts";

/** The id of each set by its slug. */
export type SetIds = ReadonlyMap<string, string>;

/** Writes the sets that are new or that have changed. It never takes one away. `named` are names that the list does not have: they add a set, and change none. */
export async function writeSets(trx: Trx, sets: readonly SourceSet[], named: Iterable<string>, stats: Stats): Promise<SetIds> {
  const { rows: saved } = await sql<{ slug: string; id: string }>`
    SELECT slug, set_id::text AS id FROM catalog.card_set WHERE game_id = ${gameId("yugioh")} AND region = 'intl'`.execute(trx);
  const ids = new Map(saved.map(({ slug, id }) => [slug, id]));
  const listed = Map.groupBy(sets, ({ set_name: name }) => slugOf(name)); // the first one counts
  const others = Map.groupBy([...named].filter((name) => !listed.has(slugOf(name)) && !ids.has(slugOf(name))), slugOf);
  const rows = [
    ...[...listed].map(([slug, [set]]) => ({
      id: ids.get(slug), slug, code: set!.set_code || null, name: set!.set_name, card_count: set!.num_of_cards, released_on: dayOf(set!.tcg_date), logo_url: set!.set_image || null,
    })),
    ...[...others].map(([slug, [name]]) => ({ id: null, slug, name })),
  ];
  const written = await save(trx, "card_set", "yugioh", rows);
  Object.assign(stats, { sets_added: written.added, sets_changed: written.changed });
  for (const [i, { slug }] of rows.entries()) ids.set(slug, written.ids[i]!);
  return ids;
}

/** The number that the source gives for a set counts codes, and is often another one. Nobody should read a percentage of such a set as sure. */
export function differentCounts({ sets, cards }: Answers): Record<string, { source: number; loaded: number }> {
  const codes = new Map<string, Set<string>>();
  for (const { card_sets: printings = [] } of cards) {
    for (const { set_name: name, set_code: code } of printings) {
      const slug = slugOf(name);
      codes.set(slug, (codes.get(slug) ?? new Set()).add(code));
    }
  }
  const found = sets.map(({ set_name: name, num_of_cards: source = 0 }) => [name, { source, loaded: codes.get(slugOf(name))?.size ?? 0 }] as const);
  return Object.fromEntries(found.filter(([, { source, loaded }]) => source !== loaded));
}
