import { sql, type Trx } from "@/server/db.ts";
import type { Stats } from "../../record.ts";
import { gameId, rowsOf } from "../../sql.ts";
import { retire, save, writeRarities } from "../write.ts";
import { rarityOf, slugOf, UNKNOWN } from "./names.ts";
import type { SetIds } from "./sets.ts";
import type { SourceCard } from "./ygoprodeck.ts";

/** The key of a printing in the source: a code alone can be of more rarities, and even of two cards. */
type Key = { setId: string; cardId: string; code: string; rarityId: number };
type Listed = Key & { small: string | null; large: string | null };
/** `art` is filled by hand for a second picture with the same key (WU-12). `byHand` is a printing that no source knows. */
export type SavedPrinting = Key & { printingId: string; art: string; isRetired: boolean; byHand: boolean };

const keyOf = ({ setId, cardId, code, rarityId }: Key) => JSON.stringify([setId, cardId, rarityId, code]);

/** The id of each rarity. What the source writes in its place is counted. */
async function raritiesOf(trx: Trx, cards: readonly SourceCard[], stats: Stats): Promise<ReadonlyMap<string, number>> {
  const given = cards.flatMap(({ card_sets: printings = [] }) => printings.map(({ set_rarity: rarity }) => rarity ?? ""));
  const notOne: Record<string, number> = {};
  for (const rarity of given) if (rarityOf(rarity) === UNKNOWN) notOne[rarity] = (notOne[rarity] ?? 0) + 1;
  const { ids, added } = await writeRarities(trx, "yugioh", given.map(rarityOf));
  Object.assign(stats, { rarities_added: added, not_a_rarity: notOne });
  return ids;
}

/**
 * A rarity or a code that the source corrects is written in the printing that is there. As a new printing it would leave the copies of somebody, with
 * their Italian code, on one that is not listed any more. It counts as a correction only when one has gone and one has come.
 */
export function correct(saved: readonly SavedPrinting[], listed: ReadonlyMap<string, Key>, what: "rarityId" | "code"): SavedPrinting[] {
  const placeOf = (one: Key) => keyOf({ ...one, [what]: null });
  const group = (ones: Iterable<Key>) => {
    const values = new Map<string, Set<string | number>>();
    for (const one of ones) values.set(placeOf(one), (values.get(placeOf(one)) ?? new Set()).add(one[what]));
    return (one: Key) => values.get(placeOf(one)) ?? new Set();
  };
  const known = new Set(saved.map(keyOf));
  const hasGone = (one: SavedPrinting) => !one.isRetired && !one.byHand && !listed.has(keyOf(one));
  const gone = group(saved.filter(hasGone));
  const come = group([...listed.values()].filter((one) => !known.has(keyOf(one))));
  return saved.map((one) => (hasGone(one) && gone(one).size === 1 && come(one).size === 1 ? { ...one, [what]: [...come(one)][0] } : one));
}

export async function writePrintings(trx: Trx, cards: readonly SourceCard[], cardIds: ReadonlyMap<SourceCard, string>, sets: SetIds, stats: Stats): Promise<void> {
  const rarities = await raritiesOf(trx, cards, stats);
  const listed = new Map<string, Listed>();
  for (const card of cards) {
    // Nothing says which picture is on which printing, so all of them have the first one.
    const { image_url_small: small = null, image_url: large = null } = card.card_images[0] ?? {};
    for (const { set_name: set, set_code: code, set_rarity: rarity } of card.card_sets ?? []) {
      const one = { setId: sets.get(slugOf(set))!, cardId: cardIds.get(card)!, code, rarityId: rarities.get(rarityOf(rarity))!, small, large };
      listed.set(keyOf(one), one);
    }
  }
  const { rows: before } = await sql<SavedPrinting>`
    SELECT p.printing_id::text AS "printingId", p.set_id::text AS "setId", p.card_id::text AS "cardId", p.collector_number AS code, p.rarity_id AS "rarityId", p.art_key AS art,
           p.retired_on IS NOT NULL AS "isRetired", p.art_key = '' AND coalesce(v.by_hand, false) AS "byHand"
      FROM catalog.printing p
      LEFT JOIN (SELECT printing_id, bool_and(is_manual) AS by_hand FROM catalog.printing_variant GROUP BY printing_id) v USING (printing_id)
     WHERE p.game_id = ${gameId("yugioh")}`.execute(trx);
  const saved = correct(correct(before, listed, "rarityId"), listed, "code");

  const isListed = (one: Key) => listed.has(keyOf(one));
  const corrected = saved.filter((one, i) => one !== before[i]);
  const withdrawn = saved.filter((one) => !isListed(one) && !one.isRetired && !one.byHand);
  const back = saved.filter((one) => isListed(one) && one.isRetired);
  const known = new Set(saved.map(keyOf));
  const added = [...listed.values()].filter((one) => !known.has(keyOf(one)));
  Object.assign(stats, { printings_added: added.length, printings_corrected: corrected.length, printings_withdrawn: withdrawn.length, printings_back: back.length });

  await retire(trx, withdrawn.map(({ printingId }) => printingId));
  await save(trx, "printing", "yugioh", [...corrected, ...back, ...added].map((one) => ({
    id: "printingId" in one ? one.printingId : null, card_id: one.cardId, set_id: one.setId, rarity_id: one.rarityId, collector_number: one.code,
  })));

  // What each printing of the answer has: its English code with the picture, and a version. More saved printings can have one key, with another picture by hand.
  const rows = rowsOf([...listed.values()], `"setId" bigint, "cardId" bigint, code text, "rarityId" integer, small text, large text`);
  const theirs = sql`catalog.printing p JOIN ${rows} ON (p.set_id, p.card_id, p.collector_number, p.rarity_id) = (n."setId", n."cardId", n.code, n."rarityId")`;
  await sql`
    MERGE INTO catalog.printing_i18n i
    USING (SELECT p.printing_id, n.code, p.art_key <> '' AS by_hand, n.small, n.large FROM ${theirs}) n ON i.printing_id = n.printing_id AND i.lang_code = 'en'
    WHEN MATCHED AND i.printed_code IS DISTINCT FROM n.code OR NOT n.by_hand AND (i.image_small_url, i.image_large_url) IS DISTINCT FROM (n.small, n.large) THEN
      UPDATE SET printed_code = n.code, image_small_url = CASE WHEN n.by_hand THEN i.image_small_url ELSE n.small END, image_large_url = CASE WHEN n.by_hand THEN i.image_large_url ELSE n.large END
    WHEN NOT MATCHED THEN
      INSERT (printing_id, lang_code, printed_code, image_small_url, image_large_url)
      VALUES (n.printing_id, 'en', n.code, CASE WHEN NOT n.by_hand THEN n.small END, CASE WHEN NOT n.by_hand THEN n.large END)`.execute(trx);
  await sql`
    INSERT INTO catalog.printing_variant (printing_id)
    SELECT p.printing_id FROM ${theirs}
     WHERE NOT EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE (v.printing_id, v.finish, v.edition, v.detail, v.size) = (p.printing_id, 'normal', 'none', '', 'standard'))`.execute(trx);
}
