import { sql, type Trx } from "@/server/db.ts";
import type { Stats } from "../../record.ts";
import { gameId, sourceId } from "../../sql.ts";
import { present } from "../values.ts";
import { save, writeRefs, writeTexts } from "../write.ts";
import { findCards, findItalian, type Saved, type SavedCard } from "./find-card.ts";
import { padded } from "./names.ts";
import type { ItalianCard, SourceCard } from "./ygoprodeck.ts";

/** Only what the source gives: the "?" of an attack is -1, and stays so. */
function attributesOf(card: SourceCard): object {
  const { card_images: images, frameType: frame, misc_info: [misc] = [] } = card;
  // A card with more pictures can have the number of another one, and a token has none printed. More than eight digits are not a number of Konami.
  const isPrinted = images.length === 1 && frame !== "token" && padded(card.id).length === 8;
  const all = {
    passcode: isPrinted ? padded(card.id) : null, konami_id: misc?.konami_id, frame, race: card.race, attribute: card.attribute, atk: card.atk, def: card.def,
    level: card.level, scale: card.scale, link: card.linkval, archetype: card.archetype, images: images.map(({ id }) => id),
  };
  return present(all);
}

async function readSaved(trx: Trx): Promise<Saved> {
  const { rows: cards } = await sql<SavedCard>`
    SELECT card_id::text AS "cardId", name, (attributes->>'konami_id')::integer AS "konamiId", coalesce(attributes->'images', '[]') AS images
      FROM catalog.card WHERE game_id = ${gameId("yugioh")} ORDER BY card_id`.execute(trx);
  const { rows: refs } = await sql<{ id: string; cardId: string }>`
    SELECT external_id AS id, card_id::text AS "cardId" FROM catalog.card_ref WHERE source_id = ${sourceId("ygoprodeck")}`.execute(trx);
  return { cards, refs: new Map(refs.map(({ id, cardId }) => [id, cardId])) };
}

/** Writes the cards with their English names and texts. Answers with the id of each one. */
export async function writeCards(trx: Trx, cards: readonly SourceCard[], stats: Stats): Promise<ReadonlyMap<SourceCard, string>> {
  const nameless = cards.find(({ name }) => !name);
  if (nameless) throw new Error(`the card ${nameless.id} has no name`);
  const found = findCards(cards, await readSaved(trx));
  const { ids, added, changed } = await save(trx, "card", "yugioh", cards.map((card) => ({
    id: found.get(card), name: card.name, type_line: card.humanReadableCardType || null, attributes: attributesOf(card),
  })));
  Object.assign(stats, { cards_added: added, cards_changed: changed });
  await writeRefs(trx, "card", "ygoprodeck", cards.map(({ id }, i) => ({ id: padded(id), to: ids[i]! }))); // an id that was of another card goes to the one that has it now
  await writeTexts(trx, cards.map(({ name, desc }, i) => ({ card_id: ids[i]!, lang_code: "en", name, rules_text: desc })));
  return new Map(cards.map((card, i) => [card, ids[i]!]));
}

/** An Italian answer never makes a card. The ones that belong to none are listed. */
export async function writeItalian(trx: Trx, italian: readonly ItalianCard[], stats: Stats): Promise<void> {
  const ids = findItalian(italian, await readSaved(trx));
  stats.italian_written = await writeTexts(trx, [...ids].map(([{ name, desc }, cardId]) => ({ card_id: cardId, lang_code: "it", name, rules_text: desc })));
  stats.italian_without_card = italian.filter((card) => !ids.has(card)).map(({ id, name }) => `${padded(id)} ${name}`);
}
