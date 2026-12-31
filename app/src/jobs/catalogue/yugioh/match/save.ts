// Writes what was confirmed: the pictures, the expansion of the set and the links (WU-12, steps 3 and 5 to 7).
import { sql, type Trx } from "@/server/db.ts";
import type { Context } from "../../../context.ts";
import { markBeforeLinks, writeLinks, type Link } from "../../../prices/links.ts";
import { writeRefs } from "../../write.ts";
import { readAnswers } from "../ygoprodeck.ts";
import { samePlace, type Choice } from "./list.ts";
import type { CardSet, Matching, Printing } from "./matching.ts";

/** Where each choice goes. `isNew` is a printing that has to be added: the same as that one, with another picture. */
type Place = Choice & { isNew: boolean };

/** A picture that is there is used. A new one goes in the printing that was chosen, or in a new printing when that one is of another product. */
function placesOf(choices: readonly Choice[], printings: readonly Printing[]): Place[] {
  const there = choices.map(({ printing, art }) => printings.find((one) => samePlace(one, printing) && one.art === art));
  const taken = new Set(there);
  return choices.map((choice, i) => {
    const printing = there[i] ?? choice.printing;
    const isNew = !there[i] && taken.has(printing);
    taken.add(printing);
    return { ...choice, printing, isNew };
  });
}

type Picture = { small: string | null; large: string | null };
/** The addresses of the pictures that the source has, from the answers of its last import. */
async function readPictures(arts: readonly string[]): Promise<(art: string) => Picture> {
  if (arts.length === 0) return () => ({ small: null, large: null });
  const images = new Map((await readAnswers()).cards.flatMap(({ card_images }) => card_images.map((one) => [String(one.id), one])));
  return (art) => ({ small: images.get(art)?.image_url_small ?? null, large: images.get(art)?.image_url ?? null });
}

const linksOf = (variantIds: readonly string[], { idProduct }: Choice["product"]): Link[] => variantIds.map((variantId) => ({ variantId, externalId: String(idProduct) }));

/** The same card with another picture: it has the same codes and the same versions. Answers with the id of the printing and of the versions. */
async function addPrinting(trx: Trx, like: Printing, art: string): Promise<Pick<Printing, "printingId" | "variantIds">> {
  const { rows: [added] } = await sql<{ id: string }>`
    INSERT INTO catalog.printing (game_id, card_id, set_id, rarity_id, collector_number, art_key)
    SELECT game_id, card_id, set_id, rarity_id, collector_number, ${art} FROM catalog.printing WHERE printing_id = ${like.printingId} RETURNING printing_id::text AS id`.execute(trx);
  const printingId = added!.id;
  await sql`
    INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code) SELECT ${printingId}, lang_code, printed_code FROM catalog.printing_i18n WHERE printing_id = ${like.printingId}`.execute(trx);
  const { rows } = await sql<{ id: string }>`
    INSERT INTO catalog.printing_variant (printing_id, finish, edition, detail, size, is_manual)
    SELECT ${printingId}, finish, edition, detail, size, true FROM catalog.printing_variant WHERE printing_id = ${like.printingId} RETURNING variant_id::text AS id`.execute(trx);
  return { printingId, variantIds: rows.map(({ id }) => id) };
}

export type Saved = { linksChanged: number; pictures: number; filesLeftOut: string[] };

export async function save({ db }: Context, set: CardSet, expansion: string, { linked, sure, printings }: Matching, choices: readonly Choice[]): Promise<Saved> {
  const places = placesOf(choices, printings);
  const toTell = places.filter(({ printing, art, isNew }) => isNew || printing.art !== art);
  const pictureOf = await readPictures(toTell.map(({ art }) => art));

  const links = [...sure, ...places.filter(({ isNew }) => !isNew).map(({ product, printing }) => [product, printing] as const)].flatMap(([product, { variantIds }]) => linksOf(variantIds, product));
  // The products that have moved, or that have lost their x, leave the versions where they were.
  const kept = new Set(links.map(({ variantId }) => variantId));
  links.push(...linked.filter(({ variantId }) => !kept.has(variantId)).map(({ variantId }) => ({ variantId, externalId: null })));

  await markBeforeLinks(db, "cardmarket", links); // nobody has a version that is not there yet
  return db.transaction().execute(async (trx) => {
    for (const { product, printing, art, isNew } of toTell) {
      let { printingId } = printing;
      if (isNew) {
        const added = await addPrinting(trx, printing, art);
        printingId = added.printingId;
        links.push(...linksOf(added.variantIds, product));
      } else await sql`UPDATE catalog.printing SET art_key = ${art}, updated_at = now() WHERE printing_id = ${printingId}`.execute(trx);
      const { small, large } = pictureOf(art);
      await sql`UPDATE catalog.printing_i18n SET image_small_url = ${small}, image_large_url = ${large} WHERE printing_id = ${printingId} AND lang_code = 'en'`.execute(trx);
    }
    await writeRefs(trx, "set", "cardmarket", [{ id: expansion, to: set.setId }]);
    const { changed, filesLeftOut } = await writeLinks(trx, "cardmarket", "yugioh", links);
    return { linksChanged: changed, pictures: toTell.length, filesLeftOut };
  });
}
