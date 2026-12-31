// The printings, with what each language has of its own (WU-08, step 7), and the count of the sets (step 4).
import { sql, type Reader, type Trx } from "@/server/db.ts";
import type { Stats } from "../../record.ts";
import { gameId, inParts, rowsOf, sourceId } from "../../sql.ts";
import { save, writeRarities } from "../write.ts";
import { savedCards } from "./cards.ts";
import { LANGUAGES, type Place } from "./file.ts";
import { rowOf, type Matched, type Saved, type SavedPrinting } from "./match.ts";
import type { Ref } from "./leads.ts";

/** What the database has, before the import. `ids` are all the ids of Scryfall. */
export async function readSaved(from: Reader): Promise<Saved & { ids: Ref[] }> {
  const { rows: printings } = await sql<SavedPrinting>`
    SELECT p.printing_id::text AS "printingId", p.set_id::text AS "setId", p.collector_number AS number, p.card_id::text AS "cardId", c.name
      FROM catalog.printing p JOIN catalog.card c USING (card_id) WHERE p.game_id = ${gameId("magic")} ORDER BY p.retired_on IS NOT NULL, p.art_key, p.printing_id`.execute(from);
  const { rows: ids } = await sql<Ref>`
    SELECT external_id AS id, printing_id::text AS "printingId", coalesce(lang_code, 'en') AS lang FROM catalog.printing_ref WHERE source_id = ${sourceId("scryfall")} ORDER BY printing_id, external_id`.execute(from);
  return { printings, ids, refs: new Map(ids.map(({ id, printingId }) => [id, printingId])), cards: await savedCards(from) };
}

/** Writes the printings that are new or have changed, and answers with the one of each number. */
export async function writePrintings(trx: Trx, places: Place[], { found, inTheWay }: Matched, cardIds: ReadonlyMap<string, string>, stats: Stats): Promise<Map<Place, string>> {
  const rarities = await writeRarities(trx, "magic", places.map((place) => rowOf(place).rarity), (code) => code[0]!.toUpperCase() + code.slice(1));
  // Two printings can exchange their numbers, and the number of a withdrawn one can go to another card. The ones in the file get theirs right after.
  await sql`UPDATE catalog.printing SET collector_number = collector_number || '-old' || printing_id, updated_at = now() WHERE printing_id = ANY (${inTheWay}::bigint[])`.execute(trx);

  const { ids, added, changed } = await save(trx, "printing", "magic", places.map((place) => {
    const { oracle, rarity, artist, released } = rowOf(place);
    return { id: found.get(place), card_id: cardIds.get(oracle), set_id: place.setId, rarity_id: rarities.ids.get(rarity), collector_number: place.number, artist, released_on: released };
  }));
  const printings = new Map(places.map((place, i) => [place, ids[i]!]));
  for (const part of inParts(places)) await writeLanguages(trx, part, printings);
  Object.assign(stats, { rarities_added: rarities.added, printings: places.length, printings_added: added, printings_changed: changed, numbers_given_to_another: inTheWay.length });
  return printings;
}

/** The id, the number, the name and the picture of each language. */
async function writeLanguages(trx: Trx, places: Place[], ids: ReadonlyMap<Place, string>) {
  const rows = places.flatMap((place) =>
    LANGUAGES.flatMap((lang) => {
      const row = place[lang];
      return row ? [{ printing: ids.get(place), lang, id: row.id, number: place.number, name: row.printedName, picture: row.picture }] : [];
    }));
  await sql`
    MERGE INTO catalog.printing_ref r
    USING ${rowsOf(rows, "printing bigint, lang text, id text")} ON r.source_id = ${sourceId("scryfall")} AND r.external_id = n.id
    WHEN MATCHED AND (r.printing_id, r.lang_code) IS DISTINCT FROM (n.printing, n.lang) THEN UPDATE SET printing_id = n.printing, lang_code = n.lang
    WHEN NOT MATCHED THEN INSERT (source_id, external_id, printing_id, lang_code) VALUES (${sourceId("scryfall")}, n.id, n.printing, n.lang)`.execute(trx);
  const name = sql`CASE WHEN n.lang = 'it' THEN coalesce(n.name, i.printed_name) ELSE n.name END`; // 04, import rule 2
  await sql`
    MERGE INTO catalog.printing_i18n i
    USING ${rowsOf(rows, "printing bigint, lang text, number text, name text, picture text")} ON i.printing_id = n.printing AND i.lang_code = n.lang
    WHEN MATCHED AND (i.printed_code, i.printed_name, i.image_large_url) IS DISTINCT FROM (n.number, ${name}, n.picture) THEN
      UPDATE SET printed_code = n.number, printed_name = ${name}, image_large_url = n.picture
    WHEN NOT MATCHED THEN
      INSERT (printing_id, lang_code, printed_code, printed_name, image_large_url) VALUES (n.printing, n.lang, n.number, n.name, n.picture)`.execute(trx);
}

/** A number that exists only in another language is not a card to have. Counted in, War of the Spark would stay at 275 of 311 for ever. */
export async function leaveOut(trx: Trx, leftOut: ReadonlyMap<string, number>): Promise<void> {
  const rows = [...leftOut].map(([set, count]) => ({ set, count }));
  await sql`
    UPDATE catalog.card_set s
       SET card_count = greatest(s.card_count + coalesce((s.attributes ->> 'left_out')::int, 0) - x.count, 0),
           attributes = s.attributes || jsonb_build_object('left_out', x.count), updated_at = now()
      FROM (SELECT a.set_id, coalesce(n.count, 0) AS count FROM catalog.card_set a LEFT JOIN ${rowsOf(rows, "set bigint, count integer")} ON n.set = a.set_id WHERE a.game_id = ${gameId("magic")}) x
     WHERE s.set_id = x.set_id AND coalesce((s.attributes ->> 'left_out')::int, 0) <> x.count`.execute(trx);
}
