-- The large test database: invented cards, as many as the real ones, and a person who owns 10,000 kinds of copies.
-- It goes into a new database that has only the migrations: psql -v ON_ERROR_STOP=1 -1 -f test/seed.sql "$DATABASE_URL"
-- The prices and the movements end today, so make the database again when it is old.
SELECT setseed(0.42);
SET LOCAL jit = off;

-- ---------- catalogue: 45,000 printings of Yu-Gi-Oh!, 21,000 of Pokémon, 97,000 of Magic ----------
CREATE TEMP TABLE size AS
SELECT g.game_id, g.code AS game, z.sets, z.cards, z.printings
  FROM (VALUES ('yugioh', 1039, 14752, 45000), ('pokemon', 205, 18000, 21000), ('magic', 700, 33000, 97000)) z (code, sets, cards, printings)
  JOIN catalog.game g USING (code);

-- A name is two of these words and a number: "Dark Dragon 118", "Oscuro Drago 118"
CREATE TEMP TABLE word (word_id int PRIMARY KEY, en text, it text);
INSERT INTO word SELECT n, split_part(pair, '/', 1), split_part(pair, '/', 2) FROM unnest(string_to_array(
  'Blue/Blu,Dark/Oscuro,Ancient/Antico,Shadow/Ombra,Dragon/Drago,Knight/Cavaliere,Storm/Tempesta,Fire/Fuoco,Water/Acqua,Forest/Foresta,'
  'Island/Isola,Mountain/Montagna,Charizard/Charizard,Pikachu/Pikachu,Mewtwo/Mewtwo,Magician/Mago,Goblin/Goblin,Elf/Elfo,Angel/Angelo,Demon/Demone,'
  'Wolf/Lupo,Tiger/Tigre,Serpent/Serpente,Golem/Golem,Spirit/Spirito,Guardian/Guardiano,Warrior/Guerriero,Wizard/Stregone,Priest/Sacerdote,King/Re,'
  'Queen/Regina,Prince/Principe,Hunter/Cacciatore,Rider/Fantino,Master/Maestro,Slayer/Assassino,Crusher/Frantumatore,Breaker/Distruttore,'
  'Keeper/Custode,Watcher/Osservatore', ',')) WITH ORDINALITY x (pair, n);

INSERT INTO catalog.rarity (game_id, code, name, sort_order) SELECT game_id, 'r' || n, 'Rarity ' || n, 1 + n % 5 FROM size, generate_series(1, 8) n;
INSERT INTO catalog.card_set (game_id, slug, code, name, released_on)
SELECT game_id, 'set-' || n, upper(substr(md5(game || n), 1, 3)), 'Set ' || n || ' of ' || game, date '2000-01-01' + (n * 9000 / sets) FROM size, generate_series(1, sets) n;

CREATE TEMP TABLE named AS
SELECT s.game_id, n, a.en || ' ' || b.en || ' ' || n AS en, a.it || ' ' || b.it || ' ' || n AS it
  FROM size s, generate_series(1, s.cards) n JOIN word a ON a.word_id = 1 + n * 7 % 40 JOIN word b ON b.word_id = 1 + (n * 13 + n / 40) % 40;
INSERT INTO catalog.card (game_id, name, type_line) SELECT game_id, en, 'Type ' || n % 9 FROM named ORDER BY game_id, n;
INSERT INTO catalog.card_i18n (card_id, lang_code, name) SELECT card_id, 'en', name FROM catalog.card;
INSERT INTO catalog.card_i18n (card_id, lang_code, name) -- a quarter of the cards has no Italian name
SELECT c.card_id, 'it', n.it FROM catalog.card c JOIN named n ON n.game_id = c.game_id AND n.en = c.name WHERE random() < 0.75;

CREATE TEMP TABLE one_set AS SELECT game_id, set_id, code, row_number() OVER (PARTITION BY game_id ORDER BY set_id) - 1 AS place FROM catalog.card_set;
CREATE TEMP TABLE one_card AS SELECT game_id, card_id, row_number() OVER (PARTITION BY game_id ORDER BY card_id) - 1 AS place FROM catalog.card;
CREATE TEMP TABLE one_rarity AS SELECT game_id, rarity_id, row_number() OVER (PARTITION BY game_id ORDER BY rarity_id) - 1 AS place FROM catalog.rarity;
ANALYZE;
INSERT INTO catalog.printing (game_id, card_id, set_id, rarity_id, collector_number, released_on)
SELECT z.game_id, c.card_id, s.set_id, r.rarity_id,
       CASE z.game WHEN 'yugioh' THEN s.code || '-EN' || lpad((1 + n / z.sets)::text, 3, '0') ELSE (1 + n / z.sets)::text END, e.released_on
  FROM size z CROSS JOIN LATERAL generate_series(0, z.printings - 1) n
  JOIN one_set s ON s.game_id = z.game_id AND s.place = n % z.sets JOIN one_card c ON c.game_id = z.game_id AND c.place = n * 31 % z.cards
  JOIN one_rarity r ON r.game_id = z.game_id AND r.place = n % 8 JOIN catalog.card_set e ON e.set_id = s.set_id
 ORDER BY z.game_id, n;
UPDATE catalog.card_set s SET card_count = p.cards, card_count_official = p.cards FROM (SELECT set_id, count(*) AS cards FROM catalog.printing GROUP BY 1) p WHERE p.set_id = s.set_id;
INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code) SELECT printing_id, 'en', collector_number FROM catalog.printing;
INSERT INTO catalog.printing_i18n (printing_id, lang_code, printed_code) SELECT printing_id, 'it', replace(collector_number, '-EN', '-IT') FROM catalog.printing WHERE random() < 0.6;
INSERT INTO catalog.printing_variant (printing_id, finish, edition)
SELECT p.printing_id, v.finish, v.edition FROM catalog.printing p JOIN size USING (game_id)
  JOIN (VALUES ('yugioh', 'normal', 'unlimited', 1), ('yugioh', 'normal', 'first', 0.6), ('pokemon', 'normal', 'none', 1), ('pokemon', 'reverse', 'none', 0.6),
               ('magic', 'normal', 'none', 1), ('magic', 'foil', 'none', 0.6)) v (game, finish, edition, share) USING (game)
 WHERE random() < v.share ORDER BY p.printing_id, v.share DESC;

ANALYZE; -- without it PostgreSQL does not know the new tables, and the rest takes ten times longer

-- ---------- people ----------
INSERT INTO portfolio.app_user (username) VALUES ('mario'), ('anna'), ('gone'); -- the first one becomes the administrator
CREATE TEMP TABLE person AS SELECT user_id, username FROM portfolio.app_user;
INSERT INTO portfolio.place (user_id, name, kind) SELECT user_id, 'Blue box', 'box' FROM person WHERE username = 'mario' UNION ALL SELECT user_id, 'Binder A', 'binder' FROM person WHERE username = 'mario';
INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code, place_id)
SELECT user_id, variant_id, CASE WHEN random() < 0.7 THEN 'it' ELSE 'en' END, (ARRAY['MT', 'NM', 'NM', 'NM', 'EX', 'GD'])[1 + floor(random() * 6)::int],
       CASE WHEN username = 'mario' AND random() < 0.65 THEN (SELECT place_id FROM portfolio.place WHERE name = CASE WHEN variant_id % 2 = 0 THEN 'Blue box' ELSE 'Binder A' END) END
  FROM (VALUES ('mario', 10000), ('anna', 500)) z (username, kinds) JOIN person USING (username)
  CROSS JOIN LATERAL (SELECT variant_id FROM catalog.printing_variant ORDER BY md5(username || variant_id) LIMIT kinds) v;
CREATE TEMP TABLE arrival AS
SELECT holding_id, 1 + floor(random() * 4)::int AS delta, 'purchase' AS kind, current_date - floor(random() * 360)::int AS occurred_on, 2.00 AS unit_price, 'EUR' AS currency,
       now() - random() * interval '300 days' AS created_at FROM portfolio.holding
UNION ALL SELECT holding_id, 1, 'pack', current_date, NULL, NULL, now() FROM portfolio.holding WHERE random() < 0.3;
-- The rules of the tables look at one card at a time. PostgreSQL chooses how when it knows the tables, so a few rows go first: 1 second in place of 50
ANALYZE portfolio.holding, arrival;
INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency, created_at) SELECT * FROM arrival WHERE holding_id % 50 = 0;
ANALYZE portfolio.movement;
INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, unit_price, currency, created_at) SELECT * FROM arrival WHERE holding_id % 50 > 0;

INSERT INTO portfolio.collection (user_id, name, game_id)
SELECT user_id, 'Collection ' || n, CASE WHEN n % 4 > 0 THEN (SELECT game_id FROM size ORDER BY game_id OFFSET n % 3 LIMIT 1) END FROM person, generate_series(1, 20) n WHERE username = 'mario'
UNION ALL SELECT user_id, 'Anna one', NULL FROM person WHERE username = 'anna';
ANALYZE portfolio.holding, portfolio.movement, portfolio.collection;
INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity) -- four kinds of copy out of ten are in one collection that takes them
SELECT c.collection_id, h.holding_id, 1 FROM portfolio.holding h JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing p USING (printing_id)
  CROSS JOIN LATERAL (SELECT collection_id FROM portfolio.collection c WHERE c.user_id = h.user_id AND (c.game_id IS NULL OR c.game_id = p.game_id)
                       ORDER BY md5(c.collection_id::text || h.holding_id) LIMIT 1) c
 WHERE random() < 0.4;
INSERT INTO portfolio.binder_pocket (collection_id, page, pocket, variant_id) -- every version in a collection has its pocket (04, rule 3 for the app)
SELECT collection_id, 1 + pos / 9, 1 + pos % 9, variant_id
  FROM (SELECT i.collection_id, h.variant_id, row_number() OVER (PARTITION BY i.collection_id ORDER BY min(i.added_at), min(p.collector_number COLLATE catalog.by_number), h.variant_id) - 1 AS pos
          FROM portfolio.collection_item i JOIN portfolio.holding h USING (holding_id) JOIN catalog.printing_variant v USING (variant_id) JOIN catalog.printing p USING (printing_id)
         GROUP BY i.collection_id, h.variant_id) n;

-- ---------- prices of a year, only for the versions that somebody owns, and no price for Yu-Gi-Oh! ----------
INSERT INTO market.exchange_rate (rate_on, base, quote, rate) SELECT day, 'EUR', 'USD', 1.1 + random() * 0.05 FROM generate_series(current_date - 400, current_date, interval '1 day') day;
INSERT INTO market.price_current (variant_id, source_id, currency, metric, reference_price, captured_on)
SELECT variant_id, source_id, 'EUR', 'trend', round((0.05 + power(random(), 6) * 200)::numeric, 2), current_date
  FROM catalog.printing_variant JOIN catalog.printing USING (printing_id) JOIN size USING (game_id), ingest.source s WHERE s.code = 'cardmarket' AND game <> 'yugioh' AND random() < 0.95;
SET LOCAL session_replication_role = replica; -- three million rows, without looking up the two foreign keys of each one: half of the time
INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, metric, reference_price)
SELECT variant_id, source_id, current_date - n, currency, metric, greatest(0.02, round((reference_price * (1 + 0.2 * sin(n / 20.0)))::numeric, 2))
  FROM market.price_current, generate_series(0, 364) n WHERE variant_id IN (SELECT variant_id FROM portfolio.holding);
SET LOCAL session_replication_role = origin;

ANALYZE;
-- What portfolio.snapshot_value() saves for each evening, for all of them at once: here every price is in euro, and there is one for every day
WITH owned AS (
  SELECT h.user_id, p.game_id, h.variant_id, day, sum(coalesce(m.delta, 0)) OVER (PARTITION BY h.holding_id ORDER BY day) AS copies
    FROM portfolio.holding h JOIN catalog.printing_variant USING (variant_id) JOIN catalog.printing p USING (printing_id)
    CROSS JOIN (SELECT current_date - n AS day FROM generate_series(0, 364) n) days
    LEFT JOIN (SELECT holding_id, occurred_on AS day, sum(delta) AS delta FROM portfolio.movement GROUP BY 1, 2) m USING (holding_id, day))
INSERT INTO portfolio.value_daily (user_id, game_id, day, cards, priced_cards, total_value)
SELECT user_id, game_id, day, sum(copies), coalesce(sum(copies) FILTER (WHERE reference_price IS NOT NULL), 0), coalesce(round(sum(copies * reference_price), 2), 0)
  FROM owned o LEFT JOIN market.price_history r ON r.variant_id = o.variant_id AND r.captured_on = o.day WHERE copies > 0 GROUP BY user_id, game_id, day;
UPDATE portfolio.app_user SET value_due_from = current_date + 1;
UPDATE portfolio.app_user SET deleted_at = now() - interval '3 days' WHERE username = 'gone';
ANALYZE portfolio.value_daily;
-- mario and anna sign in with `sample password`
INSERT INTO auth.credential (user_id, password_hash) SELECT user_id, '$argon2id$v=19$m=19456,t=2,p=1$YV7O3U2PnAMUVmW7ABLvTA$DUsN4LFvdg/NRzylNAOXhMA/FQax3Y7ZWhMqciJUR/4' FROM portfolio.app_user WHERE deleted_at IS NULL;
SELECT catalog.refresh_search();
