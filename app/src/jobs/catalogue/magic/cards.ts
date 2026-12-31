// The cards and their texts (WU-08, steps 5 and 6).
import { sql, type Reader, type Trx } from "@/server/db.ts";
import type { Stats } from "../../record.ts";
import { sourceId } from "../../sql.ts";
import { save, writeRefs, writeTexts, type Text } from "../write.ts";
import type { Catalogue } from "./file.ts";

/** The saved card of each oracle_id. */
export async function savedCards(from: Reader): Promise<Map<string, string>> {
  const { rows } = await sql<{ oracle: string; id: string }>`SELECT external_id AS oracle, card_id::text AS id FROM catalog.card_ref WHERE source_id = ${sourceId("scryfall")}`.execute(from);
  return new Map(rows.map(({ oracle, id }) => [oracle, id]));
}

/** Writes the cards that are new or have changed, and answers with all those of the file. */
export async function writeCards(trx: Trx, { cards, italian }: Catalogue, stats: Stats): Promise<ReadonlyMap<string, string>> {
  const saved = await savedCards(trx);
  const { ids, added, changed } = await save(trx, "card", "magic", cards.map(({ oracle, name, type, attributes }) => ({ id: saved.get(oracle), name, type_line: type, attributes })));
  await writeRefs(trx, "card", "scryfall", cards.map(({ oracle }, i) => ({ id: oracle, to: ids[i]! })));
  const written = await writeTexts(trx, cards.flatMap(({ oracle, name, type, text }, i): Text[] => {
    const it = italian.get(oracle);
    const english: Text = { card_id: ids[i]!, lang_code: "en", name, type_line: type, rules_text: text };
    return it ? [english, { card_id: ids[i]!, lang_code: "it", name: it.name, type_line: it.type, rules_text: it.text }] : [english];
  }));
  Object.assign(stats, { cards: cards.length, cards_added: added, cards_changed: changed, texts_written: written, cards_with_italian_name: italian.size });
  return new Map(cards.map(({ oracle }, i) => [oracle, ids[i]!]));
}
