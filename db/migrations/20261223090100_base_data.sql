-- migrate:up
INSERT INTO catalog.game (code, name) VALUES
  ('yugioh', 'Yu-Gi-Oh!'), ('pokemon', 'Pokémon'), ('magic', 'Magic: The Gathering');

INSERT INTO catalog.language (lang_code, name_native, is_ui) VALUES
  ('it', 'Italiano', true), ('en', 'English', true), ('de', 'Deutsch', false), ('fr', 'Français', false),
  ('es', 'Español', false), ('pt', 'Português', false), ('ru', 'Русский', false), ('ja', '日本語', false),
  ('ko', '한국어', false), ('zh-Hans', '简体中文', false), ('zh-Hant', '繁體中文', false);

INSERT INTO catalog.finish (code, name) VALUES
  ('normal', 'Normal'), ('foil', 'Foil'), ('etched', 'Etched foil'), ('holo', 'Holo'),
  ('reverse', 'Reverse holo'), ('lenticular', 'Lenticular'), ('metal', 'Metal');

INSERT INTO market.card_condition (condition_code, name, sort_order) VALUES
  ('MT', 'Mint', 1), ('NM', 'Near Mint', 2), ('EX', 'Excellent', 3), ('GD', 'Good', 4),
  ('LP', 'Light Played', 5), ('PL', 'Played', 6), ('PO', 'Poor', 7);

INSERT INTO ingest.source (code, name, base_url) VALUES
  ('scryfall', 'Scryfall', 'https://api.scryfall.com'),
  ('tcgdex', 'TCGdex', 'https://api.tcgdex.net/v2'),
  ('ygoprodeck', 'YGOPRODeck', 'https://db.ygoprodeck.com/api/v7'),
  ('yugipedia', 'Yugipedia', 'https://yugipedia.com/api.php'),
  ('tcgcsv', 'TCGCSV', 'https://tcgcsv.com'),
  ('cardmarket', 'Cardmarket', NULL),
  ('tcgplayer', 'TCGplayer', NULL),
  ('cardtrader', 'CardTrader', 'https://api.cardtrader.com/api/v2'),
  ('mtgjson', 'MTGJSON', 'https://mtgjson.com/api/v5'),
  ('ecb', 'European Central Bank', NULL),
  ('manual', 'Entered by hand', NULL);

INSERT INTO auth.registration DEFAULT VALUES;

-- migrate:down
TRUNCATE auth.registration, ingest.source, catalog.game, catalog.language, catalog.finish, market.card_condition RESTART IDENTITY CASCADE;
