// The cards on the login and on the registration (WU-22, step 2). The two pages draw the front from this list too, so a card is changed only here.
// A `printing_id` would be another card in another database.
import "server-only";
import type { z } from "zod";
import type { Game } from "@/contracts/values.ts";
import { db, sql } from "../db.ts";

/** `picture` is for a card with several artworks. The catalogue gives them the first one of the source, which can be of another expansion. */
type DoorCard = { game: z.output<typeof Game>; set: string; number: string; name: string; picture?: string };

/** By pocket, nine on the page. A new card needs an address in the row `en` of `catalog.printing_i18n`, or its own `picture`. */
export const DOOR = [
  { game: "yugioh", set: "LOB", number: "LOB-E001", name: "Blue-Eyes White Dragon", picture: "https://images.ygoprodeck.com/images/cards/89631139.jpg" },
  { game: "pokemon", set: "MEW", number: "199", name: "Charizard ex" },
  { game: "magic", set: "fin", number: "321", name: "Vivi Ornitier" },
  { game: "pokemon", set: "MEW", number: "200", name: "Blastoise ex" },
  { game: "yugioh", set: "LOB", number: "LOB-005", name: "Dark Magician", picture: "https://images.ygoprodeck.com/images/cards/36996508.jpg" },
  { game: "magic", set: "hob", number: "247", name: "The Arkenstone" },
  { game: "magic", set: "hob", number: "229", name: "Smaug the Magnificent" },
  { game: "yugioh", set: "LOB", number: "LOB-124", name: "Exodia the Forbidden One" },
  { game: "pokemon", set: "MEW", number: "173", name: "Pikachu" },
] as const satisfies readonly DoorCard[];

/** The address of the English picture, or null when this catalogue does not have the card. More cards can have the same number, in other rarities. */
export async function doorAddress({ game, set, number, picture }: DoorCard): Promise<string | null> {
  const { rows: [card] } = await sql<{ address: string }>`
    SELECT coalesce(${picture ?? null}, face.image_large_url, face.image_small_url) AS address
      FROM catalog.game g JOIN catalog.card_set s USING (game_id) JOIN catalog.printing p USING (set_id)
      LEFT JOIN catalog.printing_i18n face ON face.printing_id = p.printing_id AND face.lang_code = 'en'
     WHERE g.code = ${game} AND s.code = ${set} AND p.collector_number = ${number} AND coalesce(${picture ?? null}, face.image_large_url, face.image_small_url) IS NOT NULL
     ORDER BY p.printing_id LIMIT 1`.execute(db);
  return card?.address ?? null;
}
