// The duplicates as the lines of a text to send to somebody (WU-50, step 11).
import "server-only";
import type { z } from "zod";
import type * as contracts from "@/contracts/trades.ts";
import { db, sql } from "../db.ts";
import type { Viewer } from "../session.ts";
import { cardName, setName } from "../sql/name.ts";
import { amount, total } from "../sql/price.ts";
import { codeFor } from "../sql/printing.ts";
import { versionBrief, versionOrder } from "../sql/version.ts";
import type { Subject } from "../subject.ts";
import { offers, priceOfRow, shown, type Asked } from "./offered.ts";

type Texts = z.input<typeof contracts.text.output>;

const MOST_LINES = 5000;

/**
 * By game, day of the release, set, number, version and condition. The lines are chosen first: prices, names and codes are read only for them.
 * The code is in the language of the copy, because whoever reads the text has the card in hand and not this app.
 */
export async function offersText(owner: Subject, viewer: Viewer, { game, lang }: Asked): Promise<Texts> {
  const { rows: [found] } = await sql<Texts>`
    WITH ${await offers(owner, viewer, game)},
    line AS MATERIALIZED (
      SELECT o.*, v.finish, v.edition, v.detail, v.size, p.printing_id, p.collector_number, p.card_id, p.set_id, p.game_id,
             row_number() OVER (ORDER BY p.game_id, s.released_on NULLS LAST, p.set_id, n.order_number NULLS LAST, p.printing_id, ${versionOrder("v")},
                                         o.sort_order DESC, o.lang_code, o.holding_id) AS at
        FROM offer o JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id) JOIN catalog.card_set s USING (set_id)
        LEFT JOIN catalog.printing_search n USING (printing_id)
       WHERE ${shown(lang)} ORDER BY at LIMIT ${MOST_LINES}
    ), priced AS MATERIALIZED (SELECT o.*, pr.eur FROM line o LEFT JOIN LATERAL ${priceOfRow(owner)} pr ON true)
    SELECT (SELECT ${total(viewer, sql`o.copies`, sql`o.eur`)} FROM priced o) AS value,
           (SELECT count(*) FROM offer o WHERE ${shown(lang)})::int - (SELECT count(*) FROM line)::int AS "left",
           (SELECT coalesce(jsonb_agg(jsonb_build_object('game', g.code, 'name', ${setName(viewer, "s")}, 'lines', x.lines) ORDER BY x.at), '[]')
              FROM (SELECT o.set_id, min(o.at) AS at, jsonb_agg(jsonb_build_object(
                             'lang', o.lang_code, 'condition', o.condition_code, 'copies', o.copies, 'price', ${amount(viewer, sql`o.eur`)}, 'name', ${cardName(viewer, "o")},
                             'code', ${codeFor("o", "e", "u", [sql`o.lang_code`, sql`${viewer.language}`])}, 'version', ${versionBrief("o")}) ORDER BY o.at) AS lines
                      FROM (SELECT o.*, c.name FROM priced o JOIN catalog.card c USING (card_id)) o JOIN catalog.card_set e USING (set_id) JOIN catalog.game u ON u.game_id = o.game_id
                     GROUP BY o.set_id) x
              JOIN catalog.card_set s USING (set_id) JOIN catalog.game g USING (game_id)) AS sets`.execute(db);
  return found!;
}
