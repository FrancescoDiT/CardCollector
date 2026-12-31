// The cards of a set with their texts. In Pokémon a card and its printing are the same thing: the source does not say which cards are reprints.
import { sql, type Trx } from "@/server/db.ts";
import { rowsOf, sourceId } from "../../sql.ts";
import { present } from "../values.ts";
import { retire, save, writeRarities, writeRefs, writeTexts } from "../write.ts";
import type { CardAnswer, SourceCard } from "./tcgdex.ts";

/** `%3F` is the question mark of an Unown. */
const numberOf = ({ localId }: SourceCard) => decodeURIComponent(localId);

const attributesOf = (card: SourceCard) =>
  present({
    tcgdex_id: card.id, hp: card.hp, types: card.types, stage: card.stage, dex_ids: card.dexId, attacks: card.attacks, abilities: card.abilities, weaknesses: card.weaknesses,
    retreat: card.retreat, regulation_mark: card.regulationMark, resistances: card.resistances, trainer_type: card.trainerType, energy_type: card.energyType,
    suffix: card.suffix, evolves_from: card.evolveFrom,
  });

/** Writes them in their set, and says how many are new. What is saved is found by the id of the source, and written again only when it is different. */
export async function writeCards(trx: Trx, setId: string, cards: CardAnswer[]): Promise<number> {
  const { rows } = await sql<{ id: string; cardId: string; printingId: string }>`
    SELECT external_id AS id, c.card_id::text AS "cardId", p.printing_id::text AS "printingId" FROM catalog.card_ref c JOIN catalog.printing_ref p USING (source_id, external_id)
     WHERE source_id = ${sourceId("tcgdex")} AND external_id = ANY (${cards.map(({ en }) => en.id)}::text[])`.execute(trx);
  const saved = new Map(rows.map((row) => [row.id, row]));

  const { ids: cardIds, added } = await save(trx, "card", "pokemon", cards.map(({ en }) => ({ id: saved.get(en.id)?.cardId, name: en.name, type_line: en.category || null, attributes: attributesOf(en) })));
  const rarities = await writeRarities(trx, "pokemon", cards.flatMap(({ en }) => en.rarity || []));
  const { ids: printingIds } = await save(trx, "printing", "pokemon", cards.map(({ en }, i) => ({
    id: saved.get(en.id)?.printingId, card_id: cardIds[i], set_id: setId, rarity_id: rarities.ids.get(en.rarity ?? ""), collector_number: numberOf(en), artist: en.illustrator || null,
  })));
  await writeRefs(trx, "card", "tcgdex", cards.map(({ en }, i) => ({ id: en.id, to: cardIds[i]! })));
  await writeRefs(trx, "printing", "tcgdex", cards.map(({ en }, i) => ({ id: en.id, to: printingIds[i]! })));

  const texts = cards.flatMap(({ en, it }, i) => [["en", en] as const, ...(it ? [["it", it] as const] : [])].map(([language, card]) => ({ language, card, cardId: cardIds[i]!, printingId: printingIds[i]! })));
  await writeTexts(trx, texts.map(({ language, card, cardId }) => ({
    card_id: cardId, lang_code: language, name: card.name, rules_text: card.effect || null, attributes: present({ attacks: card.attacks, abilities: card.abilities, description: card.description }),
  })));
  // A picture that the source has lost stays.
  await sql`
    INSERT INTO catalog.printing_i18n AS i (printing_id, lang_code, printed_code, printed_name, image_large_url)
    SELECT n.id, n.language, n.number, n.name, n.image FROM ${rowsOf(texts.map(({ language, card, printingId }) => ({ id: printingId, language, number: numberOf(card), name: card.name, image: card.image || null })),
      "id bigint, language text, number text, name text, image text")}
        ON CONFLICT (printing_id, lang_code) DO UPDATE
       SET printed_code = excluded.printed_code, printed_name = excluded.printed_name, image_large_url = coalesce(excluded.image_large_url, i.image_large_url)
     WHERE (i.printed_code, i.printed_name, i.image_large_url) IS DISTINCT FROM (excluded.printed_code, excluded.printed_name, coalesce(excluded.image_large_url, i.image_large_url))`.execute(trx);
  return added;
}

/** The saved cards that the set does not list any more. */
export async function retireOthers(trx: Trx, setId: string, listed: string[]): Promise<string[]> {
  const { rows } = await sql<{ id: string; printingId: string }>`
    SELECT r.external_id AS id, p.printing_id::text AS "printingId" FROM catalog.printing p JOIN catalog.printing_ref r USING (printing_id)
     WHERE r.source_id = ${sourceId("tcgdex")} AND p.set_id = ${setId} AND p.retired_on IS NULL AND r.external_id <> ALL (${listed}::text[]) ORDER BY r.external_id`.execute(trx);
  await retire(trx, rows.map(({ printingId }) => printingId));
  return rows.map(({ id }) => id);
}
