// The free copies that a collection takes, for the panel that adds cards to it (WU-47, step 5).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/collections.ts";
import { PAGE_SIZE } from "@/contracts/values.ts";
import type { Scope } from "../catalogue/find.ts";
import { sql, type Reader } from "../db.ts";
import type { Looks } from "../session.ts";
import { lastAdded } from "../sql/added.ts";
import { placesOf } from "../sql/places-of-a-set.ts";
import { priceOf } from "../sql/price.ts";
import { takes } from "../sql/takes.ts";
import type { Subject } from "../subject.ts";
import { offeredRows } from "./drawn.ts";
import { ofGame, rowOf, type Collection } from "./limits.ts";
import { expansionsOf, hasWords, itsExpansion, searched, sortedBy, type Order } from "./view.ts";

type Asked = { game: Scope; search: string; order: Exclude<Order, "hand">; page: number };

/**
 * One page. What does not need a name is sorted first: price, moment or place. The names are read, and sorted, only for the groups of equal copies that touch the page,
 * which takes a third of the time.
 */
export async function offered(
  q: Reader, owner: Subject, viewer: Looks, collection: Collection, { game, search, order, page }: Asked,
): Promise<Omit<z.input<typeof contracts.offer.output>, "order">> {
  const { name, number } = sortedBy(viewer);
  const looks = hasWords(search);
  const goal = collection.set !== null || collection.custom !== null;
  const byPlace = order === "number" && goal;
  const withSets = (order === "number" && !goal) || (looks && !collection.set);
  // The key of the groups, and what comes after ORDER BY inside one of them
  const sorts = {
    value: {
      key: sql`price.eur`, way: sql`DESC NULLS LAST`, rest: name,
      from: sql`LEFT JOIN LATERAL ${priceOf(owner, sql`c.variant_id`, sql`c.lang_code`, sql`c.condition_code`)} price ON true`,
    },
    recent: { key: sql`latest.added`, way: sql`DESC NULLS LAST`, rest: name, from: sql`LEFT JOIN ${lastAdded(owner)} latest USING (holding_id)` },
    name: { key: sql`0`, way: sql``, rest: name, from: sql`` },
    number: byPlace
      ? { key: sql`place.position`, way: sql`NULLS LAST`, rest: sql`c.collector_number COLLATE catalog.by_number`, from: sql`LEFT JOIN place USING (printing_id)` }
      : { key: sql`0`, way: sql``, rest: number, from: sql`` },
  };
  const { key, way, rest, from } = sorts[order];
  const first = (page - 1) * PAGE_SIZE;
  const { rows: [answer] } = await sql<{ owned: boolean; free: number; total: number; ids: string[] }>`
    WITH taken AS MATERIALIZED (
      SELECT h.holding_id, h.variant_id, h.lang_code, h.condition_code, h.quantity - h.allocated AS free, p.printing_id, p.set_id, p.card_id, p.collector_number, g.code AS game
        FROM portfolio.holding h JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) JOIN catalog.game g USING (game_id)
             CROSS JOIN ${rowOf(collection)} k
       WHERE h.user_id = ${owner.userId} AND h.quantity > 0 AND ${await ofGame(game)} AND ${takes("k", "p")}
    ) ${withSets ? sql`, expansion AS MATERIALIZED ${expansionsOf(viewer, sql`SELECT set_id FROM taken`)}` : sql``}
      ${byPlace ? sql`, place AS MATERIALIZED (SELECT printing_id, position FROM ${placesOf(sql`SELECT 1 AS goal_id, k.followed_set_id, k.custom_set_id FROM ${rowOf(collection)} k`)} t)` : sql``}
    , listed AS MATERIALIZED (
      SELECT c.*, ${key} AS key
        FROM taken c ${from} ${looks ? sql`LEFT JOIN catalog.printing_search s USING (printing_id)` : sql``} ${looks && withSets ? itsExpansion : sql``}
       WHERE c.free > 0 ${looks ? sql`AND ${searched(search, collection)}` : sql``}
    ), near AS (
      SELECT * FROM (SELECT l.*, rank() OVER (ORDER BY key ${way}) - 1 AS before, count(*) OVER (ORDER BY key ${way}) AS until FROM listed l) g
       WHERE g.until > ${first} AND g.before < ${first + PAGE_SIZE}
    ), sorted AS (
      SELECT c.holding_id, row_number() OVER (ORDER BY c.before, ${rest}, c.variant_id, d.sort_order, c.holding_id) + (SELECT min(before) FROM near) AS at
        FROM near c JOIN market.card_condition d USING (condition_code) LEFT JOIN catalog.printing_search s USING (printing_id) ${withSets ? itsExpansion : sql``}
    )
    SELECT EXISTS (SELECT 1 FROM taken) AS owned, (SELECT coalesce(sum(free), 0)::int FROM taken) AS free, (SELECT count(*)::int FROM listed) AS total,
           ARRAY(SELECT holding_id::text FROM sorted WHERE at > ${first} AND at <= ${first + PAGE_SIZE} ORDER BY at) AS ids`.execute(q);
  const { ids, ...counts } = answer!;
  return { items: await offeredRows(q, owner, viewer, ids), page, pages: Math.max(1, Math.ceil(counts.total / PAGE_SIZE)), ...counts };
}
