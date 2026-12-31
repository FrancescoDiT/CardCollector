-- Fails with an error when a rule of the database does not hold.
CREATE FUNCTION pg_temp.must_fail(statement text, expected text, rule text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE found text;
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS found = CONSTRAINT_NAME;
    IF SQLSTATE = expected AND (rule IS NULL OR rule = found) THEN RETURN; END IF;
    RAISE EXCEPTION 'expected % %, got % % for: %', expected, rule, SQLSTATE, found, statement;
  END;
  RAISE EXCEPTION 'accepted, but it must be refused: %', statement;
END $$;
CREATE FUNCTION pg_temp.must_be(label text, actual anyelement, expected anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION '%: expected %, found %', label, expected, actual; END IF;
END $$;

INSERT INTO catalog.card_set (game_id, slug, name) SELECT game_id, 'set-' || code, name FROM catalog.game;
INSERT INTO catalog.card (game_id, name) SELECT game_id, 'Card ' || code FROM catalog.game;
INSERT INTO catalog.printing (game_id, card_id, set_id, collector_number)
  SELECT game_id, card_id, set_id, '001' FROM catalog.card JOIN catalog.card_set USING (game_id);
INSERT INTO catalog.printing_variant (printing_id) SELECT printing_id FROM catalog.printing;
INSERT INTO portfolio.app_user (username) VALUES ('one'), ('two');
INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code)
  SELECT 1, variant_id, 'it', 'NM' FROM catalog.printing_variant ORDER BY variant_id;
INSERT INTO portfolio.collection (user_id, game_id, name) VALUES (1, 1, 'one game'), (1, NULL, 'mixed'), (2, NULL, 'other user');
INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (1, 3, 'pack'), (1, 1, 'purchase'), (2, 2, 'pack');
INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity) VALUES (1, 1, 2), (2, 1, 2);

-- the pool and the collections
DO $$ BEGIN
  PERFORM pg_temp.must_be('collector numbers in order', (SELECT array_agg(n ORDER BY n COLLATE catalog.by_number) FROM unnest(ARRAY['13', '10', '12a', '2']) n), ARRAY['2', '10', '12a', '13']);
  PERFORM pg_temp.must_be('owned', (SELECT quantity FROM portfolio.holding WHERE holding_id = 1), 4);
  PERFORM pg_temp.must_be('assigned', (SELECT allocated FROM portfolio.holding WHERE holding_id = 1), 4);
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection_item SET quantity = 3 WHERE collection_id = 1', '23514', 'holding_allocation_ck');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (1, -1, ''sale'')', '23514', 'holding_allocation_ck');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.movement (holding_id, delta, kind) VALUES (2, -3, ''sale'')', '23514', 'movement_balance_ck');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.collection_item VALUES (1, 2, 1)', '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.collection_item VALUES (3, 2, 1)', '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection SET game_id = 2 WHERE collection_id = 2', '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection SET user_id = 2 WHERE collection_id = 1', '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail('INSERT INTO catalog.printing (game_id, card_id, set_id, collector_number) VALUES (1, 1, 2, ''9'')', '23503');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) VALUES (1, 1, ''it'', ''NM'')', '23505', 'holding_version_key');
  PERFORM pg_temp.must_fail('UPDATE portfolio.holding SET variant_id = 2 WHERE holding_id = 1', '23505', 'holding_version_key');
  PERFORM pg_temp.must_fail('UPDATE portfolio.holding SET variant_id = 2, lang_code = ''en'' WHERE holding_id = 1', '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail('DELETE FROM catalog.printing_variant WHERE variant_id = 1', '23001');
END $$;

-- the pockets of the mixed collection, which has two copies of card 1 in Italian. Nothing of this stays
BEGIN;
INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) VALUES (1, 1, 'de', 'NM');
INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, 2, 'pack' FROM portfolio.holding WHERE lang_code = 'de' OR holding_id = 3;
DO $$
DECLARE german bigint := (SELECT holding_id FROM portfolio.holding WHERE lang_code = 'de');
BEGIN
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.binder_pocket VALUES (2, 1, 1, 2)', '23514', 'binder_pocket_content_ck');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.binder_pocket VALUES (2, 1, 10, 1)', '23514', 'binder_pocket_pocket_check');
  INSERT INTO portfolio.collection_item VALUES (2, german, 1), (2, 2, 1);
  INSERT INTO portfolio.binder_pocket VALUES (2, 1, 5, 1), (2, 1, 6, 2);
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.binder_pocket VALUES (1, 1, 5, 2)', '23514', 'binder_pocket_content_ck'); -- it is only in the other collection
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.binder_pocket VALUES (2, 1, 7, 1)', '23505', 'binder_pocket_version_key');
  UPDATE portfolio.binder_pocket SET variant_id = CASE variant_id WHEN 1 THEN 2 ELSE 1 END WHERE collection_id = 2;
  PERFORM pg_temp.must_be('two cards swapped', (SELECT array_agg(variant_id ORDER BY pocket) FROM portfolio.binder_pocket), ARRAY[2, 1]::bigint[]);
  UPDATE portfolio.holding SET variant_id = 3 WHERE holding_id = german;
  PERFORM pg_temp.must_be('a pocket stays with the copies that are not corrected', (SELECT pocket FROM portfolio.binder_pocket WHERE variant_id = 1), 6::smallint);
  UPDATE portfolio.holding SET variant_id = 1 WHERE holding_id = german;
  PERFORM pg_temp.must_fail('UPDATE portfolio.binder_pocket SET variant_id = 3 WHERE pocket = 6', '23514', 'binder_pocket_content_ck');
  DELETE FROM portfolio.collection_item WHERE collection_id = 2 AND holding_id = 1;
  PERFORM pg_temp.must_be('a pocket stays for another language', (SELECT pocket FROM portfolio.binder_pocket WHERE variant_id = 1), 6::smallint);
  UPDATE portfolio.holding SET variant_id = 3 WHERE holding_id = german;
  PERFORM pg_temp.must_be('a pocket follows a corrected card', (SELECT pocket FROM portfolio.binder_pocket WHERE variant_id = 3), 6::smallint);
  UPDATE portfolio.holding SET variant_id = 1 WHERE holding_id = german;
  UPDATE portfolio.collection_item SET holding_id = 3 WHERE collection_id = 2 AND holding_id = german;
  PERFORM pg_temp.must_be('a pocket follows a joined card', (SELECT pocket FROM portfolio.binder_pocket WHERE variant_id = 3), 6::smallint);
  UPDATE portfolio.holding SET variant_id = 2, lang_code = 'fr' WHERE holding_id = 3;
  PERFORM pg_temp.must_be('two versions that become one keep one pocket', (SELECT array_agg(pocket) FROM portfolio.binder_pocket), ARRAY[5]::smallint[]);
  DELETE FROM portfolio.collection_item WHERE collection_id = 2 AND holding_id = 3;
  PERFORM pg_temp.must_be('a pocket stays for the last copy', (SELECT count(*) FROM portfolio.binder_pocket), 1::bigint);
  INSERT INTO portfolio.collection (user_id, name) VALUES (1, 'another mixed');
  UPDATE portfolio.collection_item SET collection_id = currval('portfolio.collection_collection_id_seq') WHERE collection_id = 2 AND holding_id = 2;
  PERFORM pg_temp.must_be('a pocket goes away when the copies change collection', (SELECT count(*) FROM portfolio.binder_pocket), 0::bigint);
  UPDATE portfolio.collection_item SET collection_id = 2 WHERE holding_id = 2;
  INSERT INTO portfolio.binder_pocket VALUES (2, 1, 5, 2);
  DELETE FROM portfolio.holding WHERE holding_id = 2;
  PERFORM pg_temp.must_be('a pocket goes away with the last copy', (SELECT count(*) FROM portfolio.binder_pocket), 0::bigint);
END $$;
ROLLBACK;

-- accounts
DO $$ BEGIN
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.app_user (username) VALUES (''ONE'')', '23505', 'app_user_username_key');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.app_user (username) VALUES (''a b'')', '23514');
  PERFORM pg_temp.must_fail('UPDATE portfolio.app_user SET currency = ''us'' WHERE user_id = 1', '23514');
  PERFORM pg_temp.must_be('starting languages, interface and new cards', (SELECT ARRAY[ui_lang, default_card_lang] FROM portfolio.app_user WHERE user_id = 1), ARRAY['en', 'it']);
  PERFORM pg_temp.must_be('starting copies to keep', (SELECT keep_copies FROM portfolio.app_user WHERE user_id = 1), 1::smallint);
  PERFORM pg_temp.must_be('the first user is administrator', (SELECT array_agg(user_id) FROM portfolio.app_user WHERE is_admin), ARRAY[1::bigint]);
  PERFORM pg_temp.must_fail('UPDATE portfolio.app_user SET is_admin = true WHERE user_id = 2', '23505', 'app_user_admin_key');
  PERFORM pg_temp.must_fail('INSERT INTO auth.credential (user_id, password_hash) VALUES (1, ''the password itself'')', '23514');
  PERFORM pg_temp.must_fail('INSERT INTO auth.session (token_hash, user_id, expires_at) VALUES (''short'', 1, now() + interval ''1 day'')', '23514');
END $$;
INSERT INTO auth.credential (user_id, password_hash) VALUES (1, '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2E$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g');
INSERT INTO auth.session (token_hash, user_id, expires_at) VALUES (sha256('token'), 1, now() + interval '30 days');

-- only a purchase has a price, and a run without a source is only for the work that reads none
DO $$ BEGIN
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.movement (holding_id, delta, kind, unit_price, currency) VALUES (1, 1, ''trade'', 2, ''EUR'')', '23514', 'movement_price_ck');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.movement (holding_id, delta, kind, unit_price, currency) VALUES (2, -1, ''purchase'', 2, ''EUR'')', '23514', 'movement_price_ck');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.movement (holding_id, delta, kind, unit_price, currency) VALUES (2, -1, ''sale'', 2, ''EUR'')', '23514', 'movement_price_ck');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.movement (holding_id, delta, kind, unit_price, currency) VALUES (1, 1, ''gift'', 2, ''EUR'')', '23514', 'movement_price_ck');
  INSERT INTO ingest.sync_run (job) VALUES ('backup');
  PERFORM pg_temp.must_fail('INSERT INTO ingest.sync_run (job) VALUES (''prices'')', '23514', 'sync_run_source_ck');
  PERFORM pg_temp.must_fail('INSERT INTO ingest.sync_run (job, source_id) VALUES (''backup'', 1)', '23514', 'sync_run_source_ck');
END $$;

-- registration: closed by a switch, and the administrator stays
BEGIN;
DO $$ BEGIN
  INSERT INTO portfolio.app_user (username, is_admin, calendar_token) VALUES ('three', true, gen_random_uuid());
  PERFORM pg_temp.must_be('nobody chooses to be administrator', (SELECT is_admin FROM portfolio.app_user WHERE username = 'three'), false);
  PERFORM pg_temp.must_fail('UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = 1', '23514', 'admin_delete_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.app_user SET deleted_at = now() WHERE username = ''three''', '23514', 'deleted_calendar_ck');
  PERFORM pg_temp.must_fail('DELETE FROM portfolio.app_user WHERE username = ''three''', '23514', 'open_account_ck');
  UPDATE portfolio.app_user SET deleted_at = now(), calendar_token = NULL WHERE username = 'three';
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.app_user (username) VALUES (''Three'')', '23505', 'app_user_username_key');
  UPDATE portfolio.app_user SET is_admin = false WHERE is_admin;
  PERFORM pg_temp.must_fail('UPDATE portfolio.app_user SET is_admin = true WHERE username = ''three''', '23514', 'admin_delete_ck');
  DELETE FROM portfolio.app_user WHERE username = 'three';
  UPDATE auth.registration SET is_open = false;
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.app_user (username) VALUES (''four'')', '23514', 'registration_open_ck');
  DELETE FROM auth.registration;
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.app_user (username) VALUES (''five'')', '23514', 'registration_open_ck');
  PERFORM pg_temp.must_fail('INSERT INTO auth.registration VALUES (false, true)', '23514');
END $$;
ROLLBACK;

-- past dates: holding 3 is bought 20 days ago and sold 5 days ago
INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) VALUES (3, 1, 'purchase', current_date - 20), (3, -1, 'sale', current_date - 5);
DO $$ BEGIN
  PERFORM pg_temp.must_be('past day marked', (SELECT value_due_from FROM portfolio.app_user WHERE user_id = 1), current_date - 20);
  PERFORM pg_temp.must_be('other user not marked', (SELECT value_due_from FROM portfolio.app_user WHERE user_id = 2), current_date);
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on) VALUES (1, 1, ''gift'', current_date + 1)', '23514', 'movement_not_future_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.movement SET occurred_on = current_date - 25 WHERE holding_id = 3 AND delta = -1', '23514', 'movement_balance_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.movement SET occurred_on = current_date WHERE holding_id = 3 AND delta = 1', '23514', 'movement_balance_ck');
END $$;

-- value: 10 euro from 15 days ago, 12 from 3 days ago
INSERT INTO market.price_history (variant_id, source_id, captured_on, currency, metric, reference_price)
  SELECT v.variant_id, s.source_id, d.day, 'EUR', 'trend', d.price
    FROM catalog.printing_variant v, ingest.source s, (VALUES (current_date - 15, 10), (current_date - 3, 12)) AS d (day, price)
   WHERE s.code = 'cardmarket';
SELECT portfolio.start_value_refresh(1, current_date) \g /dev/null
CALL portfolio.refresh_value(1, current_date);
DO $$ BEGIN
  PERFORM pg_temp.must_be('first day with a price', (SELECT min(day) FROM portfolio.value_daily WHERE user_id = 1), current_date - 15);
  PERFORM pg_temp.must_be('value before the sale', (SELECT sum(total_value) FROM portfolio.value_daily WHERE user_id = 1 AND day = current_date - 6), 10.00);
  PERFORM pg_temp.must_be('value after the sale', (SELECT sum(total_value) FROM portfolio.value_daily WHERE user_id = 1 AND day = current_date - 5), NULL::numeric);
  PERFORM pg_temp.must_be('value today', (SELECT sum(total_value) FROM portfolio.value_daily WHERE user_id = 1 AND day = current_date), 72.00);
  PERFORM pg_temp.must_be('nothing left to compute', (SELECT value_due_from FROM portfolio.app_user WHERE user_id = 1 AND value_running_from IS NULL), current_date + 1);
END $$;
-- a corrected link: the oldest prices belonged to the wrong product
DELETE FROM market.price_history WHERE captured_on = current_date - 15;
INSERT INTO portfolio.value_daily VALUES (2, 1, current_date - 10, 1, 1, 5);
SELECT portfolio.mark_value_due(1, current_date - 20) \g /dev/null
SELECT portfolio.start_value_refresh(1, current_date) \g /dev/null
CALL portfolio.refresh_value(1, current_date);
DO $$ BEGIN
  PERFORM pg_temp.must_be('no value before the first price that is left', (SELECT min(day) FROM portfolio.value_daily WHERE user_id = 1), current_date);
  PERFORM pg_temp.must_be('the value of today stays', (SELECT sum(total_value) FROM portfolio.value_daily WHERE user_id = 1 AND day = current_date), 72.00);
  PERFORM pg_temp.must_be('the days of another user stay', (SELECT count(*) FROM portfolio.value_daily WHERE user_id = 2), 1::bigint);
END $$;
UPDATE portfolio.movement SET note = 'signed', unit_price = 3, currency = 'EUR', delta = delta, occurred_on = occurred_on WHERE holding_id = 3 AND delta = 1;
DO $$ BEGIN
  PERFORM pg_temp.must_be('a note marks no day', (SELECT value_due_from FROM portfolio.app_user WHERE user_id = 1), current_date + 1);
END $$;
UPDATE portfolio.movement SET occurred_on = current_date - 2 WHERE holding_id = 3 AND delta = -1;
DO $$ BEGIN
  PERFORM pg_temp.must_be('moving a sale marks its old day', (SELECT value_due_from FROM portfolio.app_user WHERE user_id = 1), current_date - 5);
END $$;
UPDATE portfolio.holding SET lang_code = 'ja' WHERE holding_id = 3;
DO $$ BEGIN
  PERFORM pg_temp.must_be('a corrected card marks its days', (SELECT value_due_from FROM portfolio.app_user WHERE user_id = 1), current_date - 20);
  UPDATE portfolio.app_user SET value_due_from = current_date + 1 WHERE user_id = 1;
END $$;
DELETE FROM portfolio.holding WHERE holding_id = 3;
DO $$ BEGIN
  PERFORM pg_temp.must_be('deleted holding marks its days', (SELECT value_due_from FROM portfolio.app_user WHERE user_id = 1), current_date - 20);
END $$;

-- a refresh that stopped halfway is taken again, together with the changes that came later
DO $$ BEGIN
  PERFORM pg_temp.must_be('days taken', portfolio.start_value_refresh(1, current_date), current_date - 20);
  UPDATE portfolio.app_user SET value_running_from = current_date - 8 WHERE user_id = 1;
  PERFORM portfolio.mark_value_due(1, current_date - 3);
  PERFORM pg_temp.must_be('days taken again', portfolio.start_value_refresh(1, current_date), current_date - 8);
  PERFORM portfolio.mark_value_due(1, current_date - 12);
  PERFORM pg_temp.must_be('earlier days taken too', portfolio.start_value_refresh(1, current_date), current_date - 12);
END $$;

-- undo of an import: holding 4 arrives with the import and one copy is assigned
INSERT INTO portfolio.import_batch (user_id, file_name) VALUES (1, 'cards.csv'), (2, 'other.csv');
INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) VALUES (1, 1, 'en', 'NM');
INSERT INTO portfolio.movement (holding_id, delta, kind, occurred_on, import_batch_id)
  SELECT holding_id, delta, kind, current_date, 1 FROM portfolio.holding, (VALUES (3, 'purchase'), (-1, 'sale')) AS m (delta, kind) WHERE lang_code = 'en';
INSERT INTO portfolio.collection_item (collection_id, holding_id, quantity) SELECT 2, holding_id, 1 FROM portfolio.holding WHERE lang_code = 'en';
DO $$ BEGIN
  PERFORM pg_temp.must_fail('DELETE FROM portfolio.import_batch WHERE import_batch_id = 1', '23514', 'holding_allocation_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.movement SET import_batch_id = 2 WHERE import_batch_id = 1', '23514', 'movement_import_owner_ck');
  DELETE FROM portfolio.collection_item i USING portfolio.holding h WHERE h.holding_id = i.holding_id AND h.lang_code = 'en';
  DELETE FROM portfolio.import_batch WHERE import_batch_id = 1;
  PERFORM pg_temp.must_be('import undone', (SELECT quantity FROM portfolio.holding WHERE lang_code = 'en'), 0);
END $$;

-- places, binder pages, wishes and alerts
INSERT INTO portfolio.place (user_id, name, kind) VALUES (1, 'Box 1', 'box'), (2, 'Binder', 'binder');
INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) VALUES (1, 1, 'de', 'NM');
INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, 2, 'pack' FROM portfolio.holding WHERE lang_code = 'de';
INSERT INTO catalog.printing_variant (printing_id, finish) VALUES (3, 'foil'); -- variant 4, its price is 16
INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id, lang_code, condition_code, max_price, currency, note) VALUES
  (1, 3, NULL, NULL, NULL, 12, 'EUR', NULL), (1, 3, 4, 'it', 'NM', 12, 'EUR', 'for the binder'), (1, 3, NULL, NULL, NULL, NULL, NULL, NULL), (1, 3, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency) VALUES
  (1, 1, 'below', 5, 'EUR'), (1, 1, 'above', 5, 'EUR'), (1, 2, 'above', 8, 'EUR'), (1, 2, 'below', 5, 'EUR');
INSERT INTO market.price_current (variant_id, source_id, captured_on, currency, metric, reference_price)
  SELECT v.variant_id, s.source_id, current_date, 'EUR', 'trend', v.variant_id * 4 FROM catalog.printing_variant v, ingest.source s WHERE s.code = 'cardmarket';
DO $$ BEGIN
  PERFORM pg_temp.must_fail('UPDATE portfolio.holding SET place_id = 2 WHERE holding_id = 1', '23503');
  UPDATE portfolio.holding SET place_id = 1, place_note = 'row 2' WHERE holding_id = 1;
  DELETE FROM portfolio.place WHERE place_id = 1;
  PERFORM pg_temp.must_be('copies stay when a place is deleted', (SELECT quantity FROM portfolio.holding WHERE holding_id = 1 AND place_id IS NULL), 4);

  INSERT INTO portfolio.binder_pocket VALUES (1, 1, 5, 1);
  UPDATE portfolio.collection_item SET holding_id = (SELECT holding_id FROM portfolio.holding WHERE lang_code = 'de') WHERE collection_id = 1;
  PERFORM pg_temp.must_be('a pocket stays when its copies change language', (SELECT count(*) FROM portfolio.binder_pocket), 1::bigint);
  DELETE FROM portfolio.collection_item WHERE collection_id = 1;
  PERFORM pg_temp.must_be('pockets follow the collection', (SELECT count(*) FROM portfolio.binder_pocket), 0::bigint);

  PERFORM pg_temp.must_be('one row for each copy wanted', (SELECT count(*) FROM portfolio.wishlist_item WHERE user_id = 1 AND printing_id = 3), 4::bigint);
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.wishlist_item (user_id, printing_id, variant_id) VALUES (1, 3, 1)', '23503');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.wishlist_item (user_id, printing_id, max_price) VALUES (1, 3, 5)', '23514');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.wishlist_item (user_id, printing_id, triggered_on, triggered_price) VALUES (1, 3, current_date, 5)', '23514');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.wishlist_item (user_id, printing_id, paid_price) VALUES (1, 3, 5)', '23514');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.wishlist_item (user_id, printing_id, kind) VALUES (1, 3, ''sale'')', '23514');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.wishlist_item (user_id, printing_id, collection_id) VALUES (1, 3, 3)', '23503');
  INSERT INTO portfolio.collection (user_id, name) VALUES (1, 'short life');
  UPDATE portfolio.wishlist_item SET kind = 'purchase', paid_price = 11, paid_currency = 'EUR', collection_id = currval('portfolio.collection_collection_id_seq') WHERE variant_id = 4;
  DELETE FROM portfolio.collection WHERE name = 'short life';
  PERFORM pg_temp.must_be('a wish stays without its collection', (SELECT paid_price FROM portfolio.wishlist_item WHERE variant_id = 4 AND collection_id IS NULL), 11.00);
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.holding_photo (holding_id, file_name) VALUES (1, ''../secret.jpg'')', '23514');

  PERFORM pg_temp.must_be('alerts and limits reached', portfolio.fire_price_alerts(current_date), 3);
  PERFORM pg_temp.must_be('the cheapest variant reaches the limit', (SELECT triggered_price FROM portfolio.wishlist_item WHERE triggered_on = current_date), 12.00);
  PERFORM pg_temp.must_fail('UPDATE portfolio.wishlist_item SET max_price = NULL, currency = NULL WHERE triggered_on IS NOT NULL', '23514');
  PERFORM pg_temp.must_be('alert price', (SELECT triggered_price FROM portfolio.price_alert WHERE NOT is_active AND direction = 'below'), 4.00);
  PERFORM pg_temp.must_be('an alert is given once', portfolio.fire_price_alerts(current_date), 0);
  UPDATE portfolio.wishlist_item SET max_price = 13, triggered_on = NULL, triggered_price = NULL, read_at = NULL WHERE triggered_on IS NOT NULL;
  PERFORM pg_temp.must_be('a changed wish is compared again', portfolio.fire_price_alerts(current_date), 1);
  INSERT INTO portfolio.price_alert (user_id, variant_id, direction, threshold, currency) VALUES (2, 2, 'above', 8, 'EUR');
  INSERT INTO portfolio.wishlist_item (user_id, printing_id, max_price, currency) VALUES (2, 2, 9, 'EUR');
  UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = 2;
  PERFORM pg_temp.must_be('no alerts for a deleted account', portfolio.fire_price_alerts(current_date), 0);
  UPDATE portfolio.app_user SET deleted_at = NULL WHERE user_id = 2;
  PERFORM pg_temp.must_be('alerts of an account that comes back', portfolio.fire_price_alerts(current_date), 2);
  DELETE FROM portfolio.wishlist_item WHERE user_id = 2;
END $$;

-- a collection can complete a set, a set can have a reminder, a variant can stay out of the trades
INSERT INTO portfolio.trade_exclusion VALUES (1, 3);
INSERT INTO portfolio.set_reminder VALUES (1, 1);
INSERT INTO catalog.card_set (game_id, slug, name) VALUES (1, 'second', 'Second set of the same game');
INSERT INTO catalog.printing (game_id, card_id, set_id, collector_number) SELECT 1, 1, set_id, '001' FROM catalog.card_set WHERE slug = 'second';
INSERT INTO catalog.printing_variant (printing_id) SELECT max(printing_id) FROM catalog.printing;
INSERT INTO portfolio.holding (user_id, variant_id, lang_code, condition_code) SELECT 1, max(variant_id), 'fr', 'NM' FROM catalog.printing_variant;
INSERT INTO portfolio.movement (holding_id, delta, kind) SELECT holding_id, 1, 'pack' FROM portfolio.holding WHERE lang_code = 'fr';
DO $$ BEGIN
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection SET followed_set_id = 2 WHERE collection_id = 1', '23503', 'collection_followed_set_game_fk');
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection SET followed_set_id = 99 WHERE collection_id = 1', '23503', 'collection_followed_set_game_fk');
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection SET followed_set_id = 1 WHERE collection_id = 2', '23514', 'collection_followed_set_ck');
  UPDATE portfolio.collection SET game_id = 1, followed_set_id = 1 WHERE collection_id IN (1, 2);
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.collection_item SELECT 1, holding_id, 1 FROM portfolio.holding WHERE lang_code = ''fr''', '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.holding SET variant_id = (SELECT max(variant_id) FROM catalog.printing_variant) WHERE holding_id = 1', '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection SET followed_set_id = (SELECT set_id FROM catalog.card_set WHERE slug = ''second'') WHERE collection_id = 2', '23514', 'collection_content_ck');
  UPDATE portfolio.collection SET followed_set_id = NULL WHERE collection_id = 2;
  INSERT INTO portfolio.collection_item SELECT 2, holding_id, 1 FROM portfolio.holding WHERE lang_code = 'fr';
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection SET followed_set_id = 1 WHERE collection_id = 2', '23514', 'collection_content_ck');
  DELETE FROM portfolio.collection_item WHERE collection_id = 2;
  PERFORM pg_temp.must_fail('UPDATE portfolio.collection SET game_id = 2 WHERE collection_id = 1', '23503', 'collection_followed_set_game_fk');
  PERFORM pg_temp.must_fail('DELETE FROM catalog.printing_variant WHERE variant_id = 3', '23001');
  INSERT INTO catalog.card_set (game_id, slug, name) VALUES (1, 'withdrawn', 'Withdrawn set');
  UPDATE portfolio.collection SET followed_set_id = currval('catalog.card_set_set_id_seq') WHERE collection_id IN (1, 2);
  DELETE FROM catalog.card_set WHERE slug = 'withdrawn';
  PERFORM pg_temp.must_be('collections stay when the set goes away', (SELECT count(*) FROM portfolio.collection WHERE user_id = 1 AND followed_set_id IS NULL), 2::bigint);
  PERFORM pg_temp.must_be('the limit stays too', (SELECT game_id FROM portfolio.collection WHERE collection_id = 1), 1::smallint);
END $$;

-- a collection can complete a set made by the user, also with cards of two games. Nothing of this stays
BEGIN;
INSERT INTO portfolio.custom_set (user_id, name) VALUES (1, 'my set'), (2, 'my set');
DO $$
DECLARE
  mine bigint := (SELECT custom_set_id FROM portfolio.custom_set WHERE user_id = 1);
  other bigint := (SELECT custom_set_id FROM portfolio.custom_set WHERE user_id = 2);
  french bigint := (SELECT holding_id FROM portfolio.holding WHERE lang_code = 'fr'); -- its card is not in the custom set
  third bigint := (SELECT max(printing_id) FROM catalog.printing); -- the card of that holding
BEGIN
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.custom_set (user_id, name) VALUES (1, ''my set'')', '23505');
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.custom_set (user_id, name) VALUES (1, '' '')', '23514');
  INSERT INTO portfolio.custom_set_card VALUES (mine, 1, 1), (mine, 2, 2), (other, 1, 1), (other, 2, 2), (other, 3, 1), (other, third, 2);
  PERFORM pg_temp.must_fail(format('INSERT INTO portfolio.custom_set_card VALUES (%s, 1, 3)', mine), '23505', 'custom_set_card_pkey');
  PERFORM pg_temp.must_fail(format('INSERT INTO portfolio.custom_set_card VALUES (%s, 3, 0)', mine), '23514');
  PERFORM pg_temp.must_fail(format('UPDATE portfolio.collection SET custom_set_id = %s WHERE collection_id = 1', mine), '23514', 'collection_custom_set_ck');
  UPDATE portfolio.collection SET game_id = NULL WHERE collection_id = 1;
  PERFORM pg_temp.must_fail(format('UPDATE portfolio.collection SET custom_set_id = %s WHERE collection_id = 1', other), '23503', 'collection_custom_set_fk');
  INSERT INTO portfolio.collection_item VALUES (1, 1, 1), (1, french, 1);
  PERFORM pg_temp.must_fail(format('UPDATE portfolio.collection SET custom_set_id = %s WHERE collection_id = 1', mine), '23514', 'collection_content_ck');
  DELETE FROM portfolio.collection_item WHERE holding_id = french;
  UPDATE portfolio.collection SET custom_set_id = mine WHERE collection_id = 1;
  INSERT INTO portfolio.collection_item VALUES (1, 2, 1);
  PERFORM pg_temp.must_fail(format('INSERT INTO portfolio.collection_item VALUES (1, %s, 1)', french), '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail('UPDATE portfolio.holding SET variant_id = 3 WHERE holding_id = 1', '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail(format('DELETE FROM portfolio.custom_set_card WHERE custom_set_id = %s AND printing_id = 2', mine), '23514', 'collection_content_ck');
  PERFORM pg_temp.must_fail(format('UPDATE portfolio.custom_set_card SET printing_id = 3 WHERE custom_set_id = %s AND printing_id = 1', mine), '23514', 'collection_content_ck');
  UPDATE portfolio.custom_set_card SET position = 3 - position;
  UPDATE portfolio.holding SET variant_id = 2, lang_code = 'es' WHERE holding_id = 1;
  UPDATE portfolio.holding SET variant_id = 1, lang_code = 'it' WHERE holding_id = 1;
  DELETE FROM portfolio.collection_item WHERE holding_id = 2;
  DELETE FROM portfolio.custom_set_card WHERE printing_id = 2;
  INSERT INTO portfolio.custom_set_card VALUES (mine, third, 2), (mine, 3, 3);
  INSERT INTO portfolio.collection_item VALUES (1, french, 1);
  PERFORM pg_temp.must_fail('DELETE FROM portfolio.trade_exclusion; DELETE FROM catalog.printing_variant WHERE variant_id = 3; DELETE FROM catalog.printing WHERE printing_id = 3', '23001', 'custom_set_card_printing_id_fkey');
  DELETE FROM portfolio.custom_set WHERE custom_set_id = mine;
  PERFORM pg_temp.must_be('a collection stays when its custom set goes away', (SELECT count(*) FROM portfolio.collection JOIN portfolio.collection_item USING (collection_id) WHERE collection_id = 1 AND custom_set_id IS NULL), 2::bigint);
END $$;
ROLLBACK;

-- the search has a line for each printing, and a second refresh finds nothing to change
SELECT catalog.refresh_search() \g /dev/null
DO $$ BEGIN
  PERFORM pg_temp.must_be('one line for each printing', (SELECT count(*) FROM catalog.printing_search), (SELECT count(*) FROM catalog.printing));
  PERFORM pg_temp.must_be('nothing new for the search', catalog.refresh_search(), 0);
END $$;

-- the app writes only what belongs to the people, the daily jobs never see a password, and neither of them makes a table
SET ROLE cardcollector_app;
DO $$ BEGIN
  PERFORM pg_temp.must_fail('CREATE TABLE portfolio.extra ()', '42501');
  PERFORM pg_temp.must_fail('UPDATE catalog.card SET name = name', '42501');
  PERFORM pg_temp.must_fail('DELETE FROM market.price_current', '42501');
  PERFORM pg_temp.must_fail('SELECT catalog.refresh_search()', '42501');
  PERFORM pg_temp.must_be('the app reads a table of a later migration', (SELECT count(*) > 0 FROM catalog.printing_search), true);
END $$;
SET ROLE cardcollector_jobs;
DO $$ BEGIN
  PERFORM pg_temp.must_fail('CREATE TABLE catalog.extra ()', '42501');
  PERFORM pg_temp.must_fail('SELECT FROM auth.credential', '42501');
  PERFORM pg_temp.must_fail('UPDATE auth.session SET expires_at = now()', '42501');
  PERFORM pg_temp.must_be('the jobs refresh the search', catalog.refresh_search(), 0);
END $$;
RESET ROLE;

-- changes to undo and import drafts
INSERT INTO portfolio.change (user_id, change_id, operation) SELECT user_id, '00000000-0000-4000-8000-000000000001', 'places.add' FROM portfolio.app_user;
INSERT INTO portfolio.import_draft (user_id, content, separator, has_header, fields, default_day, default_kind, default_currency)
  VALUES (1, 'LOB-005', ';', false, ARRAY['code'], current_date, 'pack', 'EUR');
INSERT INTO portfolio.import_draft_row (import_draft_id, line, state, raw, problems, candidates, fitting, lang_code, condition_code, quantity, occurred_on, kind)
  SELECT import_draft_id, 1, 'missing', '{}', '[]', '{}', 0, 'it', 'NM', 1, current_date, 'pack' FROM portfolio.import_draft;
DO $$ BEGIN
  PERFORM pg_temp.must_fail('INSERT INTO portfolio.change (user_id, change_id, operation) SELECT user_id, change_id, operation FROM portfolio.change', '23505', 'change_pkey');
  PERFORM pg_temp.must_fail('UPDATE portfolio.import_draft_row SET state = ''ready''', '23514'); -- it has no version
  PERFORM pg_temp.must_fail('UPDATE portfolio.import_draft_row SET unit_price = 2, currency = ''EUR''', '23514'); -- it is not a purchase
END $$;

-- a deleted account keeps its data until it is removed for good, then everything goes away
INSERT INTO portfolio.import_batch (user_id) VALUES (1);
INSERT INTO portfolio.movement (holding_id, delta, kind, import_batch_id) SELECT 1, 1, 'pack', max(import_batch_id) FROM portfolio.import_batch;
INSERT INTO portfolio.place (user_id, name, kind) VALUES (1, 'Box 2', 'box');
UPDATE portfolio.wishlist_item SET collection_id = 1 WHERE user_id = 1;
UPDATE portfolio.holding SET place_id = (SELECT max(place_id) FROM portfolio.place) WHERE holding_id = 1;
INSERT INTO portfolio.collection_item VALUES (1, 1, 1);
INSERT INTO portfolio.binder_pocket VALUES (1, 1, 1, 1);
INSERT INTO portfolio.custom_set (user_id, name) VALUES (1, 'my set');
INSERT INTO portfolio.custom_set_card SELECT custom_set_id, 1, 1 FROM portfolio.custom_set;
UPDATE portfolio.collection SET game_id = NULL, followed_set_id = NULL, custom_set_id = (SELECT custom_set_id FROM portfolio.custom_set) WHERE collection_id = 1;
BEGIN;
UPDATE portfolio.app_user SET is_admin = false WHERE is_admin; -- the administrator could not leave
UPDATE portfolio.app_user SET is_admin = true WHERE user_id = 2;
UPDATE portfolio.app_user SET deleted_at = now() WHERE user_id = 1;
DO $$ BEGIN
  PERFORM pg_temp.must_be('the cards of a deleted account stay', (SELECT quantity FROM portfolio.holding WHERE holding_id = 1), 5);
END $$;
DELETE FROM portfolio.app_user WHERE user_id = 1;
DO $$ BEGIN
  PERFORM pg_temp.must_be('nothing left', (SELECT count(*) FROM portfolio.holding) + (SELECT count(*) FROM portfolio.movement)
    + (SELECT count(*) FROM auth.session) + (SELECT count(*) FROM auth.credential) + (SELECT count(*) FROM portfolio.wishlist_item)
    + (SELECT count(*) FROM portfolio.trade_exclusion) + (SELECT count(*) FROM portfolio.set_reminder)
    + (SELECT count(*) FROM portfolio.collection_item) + (SELECT count(*) FROM portfolio.binder_pocket) + (SELECT count(*) FROM portfolio.custom_set) + (SELECT count(*) FROM portfolio.custom_set_card)
    + (SELECT count(*) FROM portfolio.change WHERE user_id = 1) + (SELECT count(*) FROM portfolio.import_draft) + (SELECT count(*) FROM portfolio.import_draft_row), 0::bigint);
END $$;
ROLLBACK;
