// The Italian names of the expansions, which Scryfall does not have (WU-08, step 3). They come from MTGJSON.
import { sql } from "@/server/db.ts";
import type { Context } from "../../context.ts";
import type { Source } from "../../http.ts";
import type { Run } from "../../record.ts";
import { gameId } from "../../sql.ts";
import { writeItalianSets } from "../write.ts";

const LIST = "https://mtgjson.com/api/v5/SetList.json";
type NamedSet = { code: string; translations?: { Italian?: string | null } };

/** A name that is not there any more stays. The sets that MTGJSON does not have are mostly the ones of the tokens. */
export async function writeItalianNames({ db }: Context, run: Run, from: Pick<Source, "json">): Promise<void> {
  const { data, meta } = await from.json<{ data?: NamedSet[]; meta?: { version?: string } }>(LIST);
  if (!Array.isArray(data) || data.length === 0) throw new Error(`${LIST} has no sets`);
  run.version = meta?.version ?? null;
  const names = new Map(data.map(({ code, translations }) => [code.toLowerCase(), translations?.Italian?.trim()]));
  const { rows: sets } = await sql<{ setId: string; code: string; hasName: boolean }>`
    SELECT s.set_id::text AS "setId", s.code, i.set_id IS NOT NULL AS "hasName"
      FROM catalog.card_set s LEFT JOIN catalog.card_set_i18n i ON i.set_id = s.set_id AND i.lang_code = 'it' WHERE s.game_id = ${gameId("magic")}`.execute(db);
  const named = sets.flatMap(({ setId, code }) => (names.get(code) ? [{ setId, name: names.get(code)! }] : []));
  const written = await db.transaction().execute((trx) => writeItalianSets(trx, named));

  const matched = sets.filter(({ code }) => names.has(code)).length;
  const withName = sets.filter(({ code, hasName }) => hasName || names.get(code)).length;
  Object.assign(run.stats, { sets: sets.length, matched, not_matched: sets.length - matched, with_italian_name: withName, without_italian_name: sets.length - withName, names_written: written });
}
