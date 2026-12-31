// The kinds of copy with the highest price of one copy: the page of the binder and the card of each game (WU-51, step 3).
import "server-only";
import type { z } from "zod";
import type { topCards } from "@/contracts/overview.ts";
import { ownedOn, type GameCode } from "../analytics/owned.ts";
import type { Scope } from "../catalogue/find.ts";
import { db, sql } from "../db.ts";
import type { Looks } from "../session.ts";
import { amount } from "../sql/price.ts";
import { ofCopy, printingBrief } from "../sql/printing.ts";
import type { Subject } from "../subject.ts";

type Precious = z.input<typeof topCards.output>["items"][number] & { game: GameCode };

/** The first ones, or the first ones of each game. The cards without a price come after, by rarity, so a binder without prices has something to show too. */
export async function mostPrecious(owner: Subject, viewer: Looks, game: Scope, most: number, ofEach: "game" | null = null): Promise<Precious[]> {
  const { rows } = await sql<Precious>`
    SELECT o.holding_id::text AS "holdingId", ${printingBrief(viewer, "p", ofCopy(sql`o.lang_code`))} AS printing, o.lang_code AS lang,
           ${amount(viewer, sql`o.eur`)} AS price, g.code AS game
      FROM (SELECT mine.*, row_number() OVER (${ofEach === "game" ? sql`PARTITION BY game_id` : sql``}
                                              ORDER BY eur DESC NULLS LAST, r.sort_order DESC NULLS LAST, holding_id) AS at
              FROM ${await ownedOn(owner, game, null)} mine LEFT JOIN catalog.rarity r USING (rarity_id, game_id)) o
      JOIN catalog.printing p USING (printing_id) JOIN catalog.game g ON g.game_id = o.game_id
     WHERE o.at <= ${most} ORDER BY o.at`.execute(db);
  return rows;
}
