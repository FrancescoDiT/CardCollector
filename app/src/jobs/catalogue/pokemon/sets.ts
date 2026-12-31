import { sql, type Trx } from "@/server/db.ts";
import { sourceId } from "../../sql.ts";
import { dayOf } from "../values.ts";
import { save, writeItalianSets, writeRefs } from "../write.ts";
import type { SetAnswer } from "./tcgdex.ts";

/** Writes a set with its names, and answers with its id. The id of the source stays as it is: `sv10` and `SV10` are two sets. */
export async function writeSet(trx: Trx, { en, it }: SetAnswer): Promise<string> {
  const { rows: [saved] } = await sql<{ id: string }>`SELECT set_id::text AS id FROM catalog.set_ref WHERE source_id = ${sourceId("tcgdex")} AND external_id = ${en.id}`.execute(trx);
  const { ids } = await save(trx, "card_set", "pokemon", [{
    id: saved?.id, slug: en.id, code: en.abbreviation?.official || null, name: en.name, series_name: en.serie?.name, released_on: dayOf(en.releaseDate),
    card_count: en.cardCount.total, card_count_official: en.cardCount.official, icon_url: en.symbol, logo_url: en.logo,
  }]);
  const setId = ids[0]!;
  await writeRefs(trx, "set", "tcgdex", [{ id: en.id, to: setId }]);
  if (it?.name) await writeItalianSets(trx, [{ setId, name: it.name }]);
  return setId;
}
