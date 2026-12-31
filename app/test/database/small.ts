// The small catalogue, with a card for each case that the units name. Everything is invented where the real cards do not matter: prices, dates close to
// today and most of the versions. The tests look for a card by its code, never by its id, so a new card here breaks none of them.
import type pg from "pg";
import { writeSets, type Set } from "./catalogue.ts";
import { writePeople } from "./people.ts";

const yugioh = (attributes: object = {}) => ({ type: "Effect Monster", attributes: { frame: "effect", atk: 2500, def: 2100, level: 7, attribute: "DARK", race: "Spellcaster", ...attributes } });
const pokemon = (hp: number, attributes: object = {}) => ({ type: "Pokemon", attributes: { hp, stage: "Basic", types: ["Colorless"], ...attributes } });
const magic = (type: string, attributes: object = {}) => ({ type, attributes: { mana_cost: "{1}{R}", ...attributes } });
/** Yu-Gi-Oh! cards of before 2010 have both editions. */
const old = (unlimited: number | null, first: number | null) => ({ unlimited, first });

const DARK_MAGICIAN = { name: "Dark Magician", it: "Mago Nero", ...yugioh({ passcode: 46986414 }) };
const BLUE_EYES = { name: "Blue-Eyes White Dragon", it: "Drago Bianco Occhi Blu", type: "Normal Monster", attributes: { frame: "normal", atk: 3000, def: 2500, level: 8, attribute: "LIGHT", race: "Dragon" } };
const ASH = { name: "Ash Blossom & Joyous Spring", it: "Fioritura di Cenere e Primavera Gioiosa", ...yugioh({ atk: 0, def: 1800, level: 3 }) };
const ISLAND = { name: "Island", it: "Isola", ...magic("Basic Land — Island", { mana_cost: "" }) };

const YUGIOH: Set[] = [
  { game: "yugioh", code: "LOB", slug: "legend-of-blue-eyes-white-dragon", name: "Legend of Blue Eyes White Dragon", it: "La Leggenda del Drago Bianco Occhi Blu", itCode: "LDD-I",
    released: "2002-03-08", itReleased: "2003-06-01", type: "Core Booster", cards: [
      { number: "LOB-001", ...BLUE_EYES, rarity: "Ultra Rare", itCode: "LDD-I001", versions: old(85, 900) },
      { number: "LOB-005", ...DARK_MAGICIAN, rarity: "Ultra Rare", itCode: "LDD-I005", versions: old(40, 350) },
      // the reprint of the same set for another country, with numbers of its own
      { number: "LOB-EN005", ...DARK_MAGICIAN, rarity: "Ultra Rare", versions: { unlimited: 38 } },
      { number: "LOB-E005", name: "Celtic Guardian", it: "Guardiano Celtico", rarity: "Super Rare", versions: old(4, 12), ...yugioh({ atk: 1400, def: 1200, level: 4 }) },
      { number: "LOB-010", name: "Hitotsu-Me Giant", rarity: "Common", versions: old(0.3, null) },
    ] },
  { game: "yugioh", code: "MRD", slug: "metal-raiders", name: "Metal Raiders", it: "Predoni del Metallo", released: "2002-06-26", type: "Core Booster", cards: [
      { number: "MRD-005", name: "Kojikocy", rarity: "Common", versions: old(0.2, 1.1) },
      { number: "MRD-127", name: "Magician of Faith", it: "Maga della Fede", rarity: "Rare", versions: old(1.2, 15) },
    ] },
  // the source has two expansions with the code JUMP
  { game: "yugioh", code: "JUMP", slug: "shonen-jump-magazine-promotional-cards", name: "Shonen Jump Magazine Promotional Cards", released: "2003-01-01", type: "Promotional", cards: [
      { number: "JUMP-EN001", ...BLUE_EYES, rarity: "Ultra Rare", versions: { limited: 20 } },
    ] },
  { game: "yugioh", code: "JUMP", slug: "weekly-shonen-jump-promotional-cards", name: "Weekly Shonen Jump Promotional Cards", released: "2012-01-30", type: "Promotional", cards: [
      { number: "JUMP-EN067", name: "Gorz the Emissary of Darkness", it: "Gorz l'Emissario dell'Oscurità", rarity: "Ultra Rare", versions: { limited: 3 }, ...yugioh() },
    ] },
  // codes without a dash, and codes that are not the one of the expansion
  { game: "yugioh", code: "DB1", slug: "dark-beginning-1", name: "Dark Beginning 1", released: "2004-10-12", type: "Reprint", cards: [
      { number: "DB1-EN102", ...DARK_MAGICIAN, rarity: "Super Rare", versions: { unlimited: 9 } },
      { number: "DB18", name: "Sangan", rarity: "Rare", versions: { unlimited: 0.8 } },
    ] },
  { game: "yugioh", code: "DB18", slug: "dark-booster-18", name: "Dark Booster 18", released: "2018-05-04", type: "Reprint", cards: [
      { number: "DB18-EN001", name: "Sangan", rarity: "Common", versions: { first: 0.2 } },
    ] },
  // one code in seven rarities
  { game: "yugioh", code: "RA05", slug: "rarity-collection-5", name: "25th Anniversary Rarity Collection 5", it: "Collezione Rarità 5", released: -200, type: "Reprint", cards:
      (["Super Rare", "Ultra Rare", "Secret Rare", "Platinum Secret Rare", "Quarter Century Secret Rare", "Prismatic Collector's Rare", "Prismatic Ultimate Rare"] as const).map((rarity, i) => (
        { number: "RA05-EN057", ...ASH, rarity, itCode: "RA05-IT057", versions: { first: 2 + i * 6 } })) },
  { game: "yugioh", code: "BLCR", slug: "battles-of-legend-crystal-revenge", name: "Battles of Legend: Crystal Revenge", released: "2022-11-17", type: "Reprint", cards: [
      // one code on two different cards, and one in two rarities
      { number: "BLCR-EN015", name: "Crystal Beast Rainbow Dragon", rarity: "Ultra Rare", versions: { first: 1 } },
      { number: "BLCR-EN015", name: "Awakening of the Crystal Ultimates", rarity: "Ultra Rare", versions: { first: 1.5 } },
      { number: "BLCR-EN101", ...ASH, rarity: "Secret Rare", versions: { first: 9 } },
      { number: "BLCR-EN101", ...ASH, rarity: "Starlight Rare", versions: { first: 210 } },
    ] },
  { game: "yugioh", code: "NECH", slug: "the-new-challengers", name: "The New Challengers", released: "2014-11-06", type: "Core Booster", cards: [
      { number: "NECH-EN010", name: "Performapal Lizardraw", rarity: "Common", versions: old(0.1, 0.2) },
      { number: "NECH-ENS10", name: "D/D/D Wave King Caesar", rarity: "Super Rare", versions: { first: 1 }, ...yugioh({ frame: "xyz", level: 6, atk: 2400, def: 1200 }) },
      // the only code of the card, and the source has taken it away
      { number: "NECH-EN099", name: "The Forgotten Challenger", rarity: "Rare", versions: { first: 0.5 }, retired: true },
    ] },
  { game: "yugioh", code: "SGX3", slug: "speed-duel-gx-duelists-of-shadows", name: "Speed Duel GX: Duelists of Shadows", released: "2022-10-13", type: "Speed Duel", count: 4, cards: [
      { number: "SGX3-ENA01", name: "Vampire Lord", it: "Signore dei Vampiri", rarity: "Common", versions: { first: 0.3 } },
      { number: "SGX3-ENS01", name: "D.D. Crow", it: "Corvo D.D.", rarity: "Secret Rare", versions: { first: 6 }, ...yugioh({ atk: 100, def: 100, level: 1 }) },
    ] },
  { game: "yugioh", code: "SR03", slug: "structure-deck-machine-reactor", name: "Structure Deck: Machine Reactor", it: "Structure Deck: Reattore Meccanico", released: "2017-04-13", type: "Structure Deck", cards: [
      { number: "SR03-EN001", name: "Ancient Gear Reactor Dragon", rarity: "Ultra Rare", versions: old(0.7, 0.9), ...yugioh({ level: 9, atk: 3000, def: 3000 }) },
      { number: "SR03-ENTKN", name: "Ancient Gear Token", rarity: "unknown", versions: { first: null }, type: "Token", attributes: { frame: "token", atk: -1, def: -1 } },
    ] },
  { game: "yugioh", code: "CHIM", slug: "chimera-duelists", name: "Chimera Duelists", released: -20, type: "Core Booster", cards: [
      { number: "CHIM-EN050", name: "I:P Masquerena", it: "I:P Mascherena", itCode: "CHIM-IT050", rarity: "Ultra Rare", versions: { first: 14 }, ...yugioh({ frame: "link", link: 2, level: 0, atk: 800, def: -1 }) },
      { number: "CHIM-EN051", name: "S:P Little Knight", rarity: "Secret Rare", versions: { first: 32 }, ...yugioh({ frame: "link", link: 2, level: 0, atk: 1600, def: -1 }) },
      // a card with two codes in one expansion
      { number: "CHIM-EN052", name: "Exodia the Forbidden One", it: "Exodia il Proibito", rarity: "Ultra Rare", versions: { first: 5 } },
      { number: "CHIM-ENSE1", name: "Exodia the Forbidden One", it: "Exodia il Proibito", rarity: "Ultra Rare", versions: { limited: 4 } },
      // the same code and rarity with two pictures
      { number: "CHIM-EN053", ...DARK_MAGICIAN, rarity: "Ultra Rare", versions: { first: 7 } },
      { number: "CHIM-EN053", ...DARK_MAGICIAN, rarity: "Ultra Rare", versions: { first: 11 }, art: "alternate" },
    ] },
  { game: "yugioh", code: "TMRW", slug: "duelists-of-tomorrow", name: "Duelists of Tomorrow", released: 25, type: "Core Booster", count: 100, cards: [
      { number: "TMRW-EN001", ...BLUE_EYES, rarity: "Secret Rare", versions: { first: null } },
    ] },
];

const POKEMON: Set[] = [
  { game: "pokemon", code: "BS", slug: "base1", name: "Base Set", it: "Set Base", released: "1999-01-09", series: "Base", official: 102, cards: [
      { number: "4", name: "Charizard", it: "Charizard", rarity: "Rare", ...pokemon(120, { stage: "Stage2", types: ["Fire"] }), versions: { "holo unlimited": 420, "holo first 1999-2000-copyright": 9000, "holo first": 5200, "holo shadowless": 1100 } },
      { number: "5", name: "Clefairy", it: "Clefairy", rarity: "Rare", ...pokemon(40), versions: { "holo unlimited": 25, "holo first": 180 } },
      { number: "14", name: "Raichu", it: "Raichu", rarity: "Rare", ...pokemon(80), versions: { "holo unlimited": 45, "holo first": 300 } },
      { number: "44", name: "Bulbasaur", it: "Bulbasaur", rarity: "Common", ...pokemon(40), versions: { unlimited: 3, first: 40 } },
      { number: "58", name: "Pikachu", it: "Pikachu", rarity: "Common", ...pokemon(40, { types: ["Lightning"] }), versions: { unlimited: 5, first: 90, "first red-cheeks": 160 } },
      { number: "88", name: "Professor Oak", it: "Professor Oak", rarity: "Uncommon", type: "Trainer", attributes: { hp: 0 }, versions: { unlimited: 0.5 } },
    ] },
  { game: "pokemon", code: "MEW", slug: "sv03.5", name: "151", it: "151", released: "2023-09-22", series: "Scarlet & Violet", official: 165, count: 207, cards: [
      { number: "006", name: "Charizard ex", it: "Charizard-ex", rarity: "Double rare", ...pokemon(330, { stage: "Stage2" }), versions: { holo: 6 } },
      { number: "037", name: "Vulpix", it: "Vulpix", rarity: "Common", ...pokemon(60), versions: { normal: 0.1, reverse: 0.4, "reverse masterball": 3 } },
      { number: "151", name: "Mew ex", it: "Mew-ex", rarity: "Double rare", ...pokemon(180), versions: { holo: 4, "holo jumbo": 5 } },
      { number: "165", name: "Mew", rarity: "Rare", ...pokemon(60), versions: { reverse: 1, holo: 1.2 } },
      { number: "173", name: "Pikachu", it: "Pikachu", rarity: "Illustration rare", ...pokemon(60), versions: { holo: 35 } },
      { number: "193", name: "Mew ex", it: "Mew-ex", rarity: "Ultra Rare", ...pokemon(180), versions: { holo: 14 } },
      { number: "199", name: "Charizard ex", it: "Charizard-ex", rarity: "Special illustration rare", ...pokemon(330), versions: { holo: 240 } },
      { number: "205", name: "Mew ex", it: "Mew-ex", rarity: "Hyper rare", ...pokemon(180), versions: { holo: 20 } },
    ] },
  { game: "pokemon", code: "EX", slug: "ecard1", name: "Expedition Base Set", released: "2002-09-15", series: "E-Card", official: 165, count: 165, cards: [
      { number: "6", name: "Charizard", it: "Charizard", rarity: "Rare", ...pokemon(120), versions: { holo: 600, reverse: 700 } },
    ] },
  // the numbers up to here have no zeros in front, and after it they have
  { game: "pokemon", code: "DAA", slug: "swsh3", name: "Darkness Ablaze", it: "Fiamme Oscure", released: "2020-08-14", series: "Sword & Shield", official: 189, cards: [
      { number: "20", name: "Charizard VMAX", it: "Charizard VMAX", rarity: "Holo Rare VMAX", ...pokemon(330), versions: { holo: 28 } },
    ] },
  { game: "pokemon", code: "ASR", slug: "swsh10", name: "Astral Radiance", it: "Lucentezza Siderale", released: "2022-05-27", series: "Sword & Shield", official: 189, cards: [
      { number: "020", name: "Dartrix", it: "Dartrix", rarity: "Uncommon", ...pokemon(90), versions: { normal: 0.1, reverse: 0.2 } },
    ] },
  { game: "pokemon", code: "PAL", slug: "sv02", name: "Paldea Evolved", it: "Evoluzioni a Paldea", released: "2023-06-09", series: "Scarlet & Violet", official: 193, cards: [
      { number: "001", name: "Hoppip", it: "Hoppip", rarity: "Common", ...pokemon(30), versions: { normal: 0.1, reverse: 0.2 } },
    ] },
  { game: "pokemon", code: "LOR", slug: "swsh11", name: "Lost Origin", it: "Origine Perduta", released: "2022-09-09", series: "Sword & Shield", official: 196, cards: [
      { number: "116", name: "Drapion", it: "Drapion", rarity: "Uncommon", ...pokemon(140), versions: { normal: 0.1, reverse: 0.2 } },
    ] },
  { game: "pokemon", code: "LOR:TG", slug: "swsh11tg", name: "Lost Origin Trainer Gallery", released: "2022-09-09", series: "Sword & Shield", official: 30, parent: "swsh11", cards: [
      { number: "TG01", name: "Parasect", rarity: "Rare", ...pokemon(120), versions: { holo: 1 } },
      { number: "TG06", name: "Chandelure", rarity: "Rare", ...pokemon(140), versions: { holo: 1.5 } },
      { number: "TG12", name: "Pikachu", rarity: "Rare", ...pokemon(60), versions: { holo: 8 } },
    ] },
  { game: "pokemon", code: "AQ", slug: "ecard2", name: "Aquapolis", released: "2003-01-15", series: "E-Card", official: 147, cards: [
      { number: "16", name: "Kingdra", rarity: "Rare", ...pokemon(110), versions: { normal: 40, reverse: 55 } },
      { number: "H01", name: "Ampharos", rarity: "Rare", ...pokemon(110), versions: { holo: 210 } },
    ] },
  { game: "pokemon", code: "SK", slug: "ecard3", name: "Skyridge", released: "2003-05-12", series: "E-Card", official: 144, cards: [
      { number: "H01", name: "Alakazam", rarity: "Rare", ...pokemon(100), versions: { holo: 380 } },
    ] },
  { game: "pokemon", code: "SVP", slug: "swshp", name: "SWSH Black Star Promos", released: "2019-11-15", series: "Sword & Shield", cards: [ // no total on the cards
      { number: "SWSH020", name: "Pikachu", rarity: "Promo", ...pokemon(60), versions: { holo: 12, "holo jumbo": 6, "holo staff+worlds-2019": null, "holo set-logo|cosmos": 13 } },
    ] },
  { game: "pokemon", code: "XYP", slug: "xyp", name: "XY Black Star Promos", released: "2013-10-12", series: "XY", cards: [
      { number: "XY150a", name: "Yveltal EX", rarity: "Promo", ...pokemon(170), versions: { holo: 4 } },
    ] },
  { game: "pokemon", code: "AOR", slug: "xy7", name: "Ancient Origins", it: "Antiche Origini", released: "2015-08-12", series: "XY", official: 98, cards: [
      { number: "75a", name: "Hex Maniac", rarity: "Uncommon", type: "Trainer", attributes: { hp: 0 }, versions: { holo: 2 } },
    ] },
  { game: "pokemon", code: "CEL", slug: "cel25", name: "Celebrations", it: "Gran Festa", released: "2021-10-08", series: "Sword & Shield", official: 25, cards: [
      { number: "11", name: "Mew", it: "Mew", rarity: "Rare", ...pokemon(60), versions: { holo: 3 } },
    ] },
  { game: "pokemon", code: "PAF", slug: "sv04.5", name: "Paldean Fates", it: "Destino di Paldea", released: "2024-01-26", series: "Scarlet & Violet", official: 91, cards: [
      { number: "012", name: "Entei", it: "Entei", rarity: "Rare", ...pokemon(130), versions: { normal: 0.2, reverse: 0.3 } },
    ] },
  { game: "pokemon", code: "PL", slug: "pl1", name: "Platinum", it: "Platino", released: "2009-02-11", series: "Platinum", official: 127, cards: [
      { number: "10", name: "Manectric", rarity: "Rare", ...pokemon(80), versions: { holo: 6, reverse: 5 } },
    ] },
  { game: "pokemon", code: "MT", slug: "dp2", name: "Mysterious Treasures", it: "Tesori Misteriosi", released: "2007-08-22", series: "Diamond & Pearl", official: 123, cards: [
      { number: "5", name: "Celebi", rarity: "Rare", ...pokemon(70), versions: { holo: 9 } },
    ] },
  { game: "pokemon", code: "NXT", slug: "me09", name: "Next Horizon", it: "Prossimo Orizzonte", released: 40, series: "Mega Evolution", official: 120, count: 180, cards: [] }, // announced, no card yet
];

const MAGIC: Set[] = [
  { game: "magic", code: "khm", slug: "khm", name: "Kaldheim", it: "Kaldheim", released: "2021-02-05", type: "expansion", cards: [
      { number: "1", name: "Axgard Braggart", it: "Fanfarone di Axgard", rarity: "Common", ...magic("Creature — Dwarf Warrior", { power: "3", toughness: "3" }), versions: { normal: 0.1, foil: 0.2 } },
      { number: "2", name: "Battershield Warrior", it: "Guerriera Scudopugno", rarity: "Uncommon", ...magic("Creature — Human Warrior", { power: "2", toughness: "2" }), versions: { normal: 0.1, foil: 0.3 } },
      { number: "10", name: "Doomskar", rarity: "Rare", ...magic("Sorcery"), versions: { normal: 4, foil: 6 } },
      { number: "12a", name: "Brazen Borrower // Petty Theft", it: "Furfante Sfrontato // Piccolo Furto", rarity: "Mythic", ...magic("Creature // Instant", { faces: [{ mana_cost: "{1}{U}{U}", power: "3", toughness: "1" }, { mana_cost: "{1}{U}" }] }), versions: { normal: 12, foil: 19 } },
      { number: "277", name: "Alrund's Epiphany", rarity: "Mythic", ...magic("Sorcery"), versions: { normal: 1, foil: 2 } },
      { number: "277-old35", name: "Showdown of the Skalds", rarity: "Rare", ...magic("Enchantment — Saga"), versions: { normal: 1.5 }, retired: true }, // withdrawn, and its number is of another card
    ] },
  { game: "magic", code: "fin", slug: "fin", name: "Final Fantasy", it: "Final Fantasy", released: "2025-06-13", type: "expansion", count: 309, cards: [
      { number: "115", name: "Sephiroth, Fabled SOLDIER", rarity: "Mythic", printedName: "Sephiroth, One-Winged Angel", ...magic("Legendary Creature — Human Avatar Soldier", { power: "3", toughness: "3" }), versions: { normal: 40, foil: 55 } },
      { number: "116", name: "Lightning Bolt", it: "Fulmine", rarity: "Uncommon", ...magic("Instant"), versions: { normal: 1, foil: 3, etched: 8 } },
      { number: "300", ...ISLAND, rarity: "Common", versions: { normal: 0.1, foil: 0.3 } },
      { number: "301", ...ISLAND, rarity: "Common", versions: { normal: 0.1, foil: 0.4 } },
    ] },
  { game: "magic", code: "mrd", slug: "mrd", name: "Mirrodin", it: "Mirrodin", released: "2003-10-02", type: "expansion", cards: [ // the code of an expansion of Yu-Gi-Oh! too
      { number: "5", name: "Blinding Beam", it: "Raggio Accecante", rarity: "Common", ...magic("Instant"), versions: { normal: 0.1, foil: 0.5 } },
    ] },
  { game: "magic", code: "hob", slug: "hob", name: "The Hobbit", released: 12, type: "expansion", cards: [
      { number: "247", name: "The One Ring", it: "L'Unico Anello", rarity: "Mythic", ...magic("Legendary Artifact"), versions: { normal: 60, foil: null } },
    ] },
  { game: "magic", code: "7ed", slug: "7ed", name: "Seventh Edition", it: "Settima Edizione", released: "2001-04-11", type: "core", cards: [
      { number: "35★", name: "Serra Angel", it: "Angelo di Serra", rarity: "Rare", ...magic("Creature — Angel", { power: "4", toughness: "4" }), versions: { foil: 70 } },
    ] },
  { game: "magic", code: "10e", slug: "10e", name: "Tenth Edition", it: "Decima Edizione", released: "2007-07-13", type: "core", cards: [
      { number: "165", name: "Wear // Tear", it: "Usurare // Lacerare", rarity: "Uncommon", ...magic("Instant // Instant"), versions: { normal: 0.4, foil: 2 } },
      { number: "372", ...ISLAND, rarity: "Common", versions: { normal: 0.2 } },
    ] },
  { game: "magic", code: "plst", slug: "plst", name: "The List", released: "2020-09-26", type: "masters", parent: "khm", cards: [
      { number: "KHM-380", name: "Doomskar", rarity: "Rare", ...magic("Sorcery"), versions: { normal: 3 } },
    ] },
  { game: "magic", code: "phpr", slug: "phpr", name: "HarperPrism Book Promos", released: "1994-09-01", type: "promo", cards: [ // nobody knows its Italian name
      { number: "1", name: "Arena", rarity: "Rare", ...magic("Land"), versions: { normal: 8 } },
    ] },
  // only in other languages, so nothing of it is here, and the app never lists it
  { game: "magic", code: "ren", slug: "ren", name: "Renaissance", released: "1995-08-01", type: "masters", count: 0, cards: [] },
];

/** The numbers of each table start far from those of the others, so the id of a thing in the place of another one never finds something by chance. */
async function keepNumbersApart(owner: pg.Client) {
  const { rows } = await owner.query<{ name: string; column: string }>(`
    SELECT format('%I.%I', table_schema, table_name) AS name, column_name AS column FROM information_schema.columns
     WHERE is_identity = 'YES' AND (table_schema = 'portfolio' AND table_name <> 'app_user' OR table_schema = 'catalog' AND table_name <> 'game') ORDER BY 1`);
  for (const [i, { name, column }] of rows.entries()) await owner.query(`ALTER TABLE ${name} ALTER COLUMN ${column} RESTART WITH ${(i + 1) * 10_000 + 1}`);
}

export async function fillSmall(owner: pg.Client) {
  await keepNumbersApart(owner);
  await writeSets(owner, [...YUGIOH, ...POKEMON, ...MAGIC]);
  // Two cards that nobody can add: one without a printing, one with a printing and no version.
  await owner.query(`INSERT INTO catalog.card (game_id, name) SELECT game_id, 'Card Without a Printing' FROM catalog.game WHERE code = 'yugioh'`);
  await owner.query(`
    WITH c AS (INSERT INTO catalog.card (game_id, name) SELECT game_id, 'Card Without a Version' FROM catalog.game WHERE code = 'yugioh' RETURNING card_id, game_id)
    INSERT INTO catalog.printing (game_id, card_id, set_id, collector_number) SELECT game_id, card_id, set_id, 'MRD-999' FROM c JOIN catalog.card_set s USING (game_id) WHERE s.slug = 'metal-raiders'`);
  await writePeople(owner);
}
