// How the binder is divided, in the five ways of the page (WU-51, step 9).
import "server-only";
import type { z } from "zod";
import type { mix } from "@/contracts/analytics.ts";
import { Condition, type CardLanguage, type Total } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { total } from "../sql/price.ts";
import type { Subject } from "../subject.ts";
import { cents, written } from "./cents.ts";
import { endOf, ownedOn, rateDay, type GameCode } from "./owned.ts";
import type { Days } from "./period.ts";
import { setsById } from "./sets.ts";

type Mix = z.input<typeof mix.output>;

/** What `GROUPING` says of a row: a bit for each column that is not in its group. */
const WAYS = { game: 0b01111, set: 0b10111, rarity: 0b01011, lang: 0b11101, condition: 0b11110, all: 0b11111 } as const;
type Row = {
  way: number; game: GameCode; setId: string; rarity: string | null; lang: z.output<typeof CardLanguage>; condition: z.output<typeof Condition>;
  copies: number; value: z.input<typeof Total>;
};

const MOST = 8;
/** The groups to show and the others. A single one would take the place of its name, so it is shown. */
const cut = <Row>(rows: Row[]) => (rows.length <= MOST + 1 ? { shown: rows, others: [] } : { shown: rows.slice(0, MOST), others: rows.slice(MOST) });

/** `largestFirst` is false for rows that have an order of their own. */
function ranking<What>(rows: Row[], what: (row: Row) => What, largestFirst = true) {
  const worth = (row: Row) => cents(row.value.value);
  const ranked = (of: Row[], size: (row: Row) => number) => {
    const sum = (some: Row[]) => some.reduce((all, row) => all + size(row), 0);
    const whole = sum(of);
    const { shown, others } = cut(largestFirst ? of.toSorted((a, b) => size(b) - size(a)) : of);
    return { shown, others: others.length === 0 ? null : { groups: others.length, size: sum(others), share: sum(others) / whole }, share: (row: Row) => size(row) / whole };
  };
  const copies = ranked(rows, (row) => row.copies);
  const value = ranked(rows.filter((row) => row.value.priced > 0), worth);
  return {
    byCopies: {
      groups: copies.shown.map((row) => ({ what: what(row), copies: row.copies, share: copies.share(row) })),
      rest: copies.others && { groups: copies.others.groups, copies: copies.others.size, share: copies.others.share },
    },
    byValue: {
      groups: value.shown.map((row) => ({ what: what(row), value: row.value.value, share: value.share(row) })),
      rest: value.others && { groups: value.others.groups, value: written(value.others.size), share: value.others.share },
    },
  };
}

/** One query gives the five ways together. A rarity goes with its game, or the cards without one of three games would be one group. */
export async function mixOn(owner: Subject, viewer: Looks, game: Scope, days: Days): Promise<Mix> {
  const when = endOf(days);
  const { rows } = await sql<Row>`
    SELECT GROUPING(o.game_id, o.set_id, o.rarity_id, o.lang_code, o.condition_code) AS way,
           (SELECT code FROM catalog.game g WHERE g.game_id = o.game_id) AS game, o.set_id::text AS "setId",
           (SELECT name FROM catalog.rarity r WHERE r.rarity_id = o.rarity_id) AS rarity,
           o.lang_code AS lang, o.condition_code AS condition, coalesce(sum(o.copies), 0)::int AS copies, ${total(viewer, sql`o.copies`, sql`o.eur`, rateDay(when))} AS value
      FROM (SELECT game_id, set_id, r.rarity_id, lang_code, condition_code, copies, eur
              FROM ${await ownedOn(owner, game, when)} mine LEFT JOIN (SELECT rarity_id FROM catalog.rarity WHERE code <> 'unknown') r USING (rarity_id)) o
     GROUP BY GROUPING SETS ((game_id), (set_id), (game_id, rarity_id), (lang_code), (condition_code), ())
     ORDER BY o.game_id, o.set_id, o.rarity_id, o.lang_code, o.condition_code`.execute(db); // so equal groups are always in the same order
  const of = (way: keyof typeof WAYS) => rows.filter((row) => row.way === WAYS[way]);
  const bySet = ranking(of("set"), ({ setId }) => setId);
  const sets = await setsById(viewer, [...new Set([...bySet.byCopies.groups, ...bySet.byValue.groups].map(({ what }) => what))]);
  const named = <Group extends { what: string }>(groups: Group[]) => groups.map((group) => ({ ...group, what: sets.get(group.what)! }));
  return {
    game: game === null ? ranking(of("game"), (row) => row.game) : null,
    set: { byCopies: { ...bySet.byCopies, groups: named(bySet.byCopies.groups) }, byValue: { ...bySet.byValue, groups: named(bySet.byValue.groups) } },
    rarity: ranking(of("rarity"), (row) => ({ game: row.game, name: row.rarity })),
    lang: ranking(of("lang"), (row) => row.lang),
    condition: ranking(of("condition").sort((a, b) => Condition.options.indexOf(a.condition) - Condition.options.indexOf(b.condition)), (row) => row.condition, false),
    unpriced: of("all")[0]!.value.unpriced,
  };
}
