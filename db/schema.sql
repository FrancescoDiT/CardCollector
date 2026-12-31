\restrict dbmate

-- Dumped from database version 18.7 (Debian 18.7-1.pgdg13+5)
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: auth; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA auth;


--
-- Name: catalog; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA catalog;


--
-- Name: ingest; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA ingest;


--
-- Name: market; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA market;


--
-- Name: portfolio; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA portfolio;


--
-- Name: by_number; Type: COLLATION; Schema: catalog; Owner: -
--

CREATE COLLATION catalog.by_number (provider = icu, locale = 'und-u-kn');


--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: check_registration(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.check_registration() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE v_open boolean;
BEGIN
  SELECT is_open INTO v_open FROM auth.registration FOR UPDATE; -- one registration at a time
  IF v_open IS NOT TRUE THEN
    RAISE EXCEPTION 'the registration is closed'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'registration_open_ck';
  END IF;
  NEW.is_admin := NOT EXISTS (SELECT 1 FROM portfolio.app_user WHERE is_admin);
  RETURN NEW;
END $$;


--
-- Name: plain(text); Type: FUNCTION; Schema: catalog; Owner: -
--

CREATE FUNCTION catalog.plain(t text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    RETURN regexp_replace(regexp_replace(NORMALIZE(lower((t COLLATE pg_c_utf8)), NFD), '[\u0300-\u036f''’.:]'::text, ''::text, 'g'::text), '([a-z])/(?=[a-z])'::text, '\1'::text, 'g'::text);


--
-- Name: refresh_search(); Type: FUNCTION; Schema: catalog; Owner: -
--

CREATE FUNCTION catalog.refresh_search() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    SET enable_nestloop TO 'off'
    SET work_mem TO '64MB'
    AS $$
DECLARE changed integer;
BEGIN
  LOCK TABLE catalog.printing_search IN SHARE ROW EXCLUSIVE MODE; -- one at a time, and the searches go on
  UPDATE catalog.rarity r SET sort_order = CASE -- the tier of a new rarity, from its words. A value corrected by hand stays
      WHEN g.code = 'magic' THEN coalesce(array_position('{common,uncommon,rare}'::text[], lower(r.name)), 4)
      WHEN g.code = 'pokemon' THEN CASE WHEN r.name ~* 'uncommon' THEN 2 WHEN r.name ~* 'common|none' THEN 1 WHEN r.name ~* 'secret|hyper|special|crown' THEN 5
        WHEN r.name ~* 'ultra|double|illustration|shiny|amazing|radiant|ace|vmax|vstar|legend|prime|lv\.x|full art' THEN 4 ELSE 3 END
      WHEN r.name ~* 'secret|ghost|ultimate|starlight|collector|platinum|grand master' THEN 5 WHEN r.name ~* 'ultra|gold' THEN 4
      WHEN r.name ~* 'super (rare|parallel)|mosaic|starfoil|shatterfoil' THEN 3 WHEN r.name ~* 'rare' AND r.name !~* 'normal' THEN 2 ELSE 1 END
    FROM catalog.game g WHERE g.game_id = r.game_id AND r.sort_order IS NULL;
  WITH names AS ( -- every name of a card, in any language
    SELECT card_id, string_agg(DISTINCT replace(catalog.plain(name), '-', ' '), E'\t') AS every_name, max(name) FILTER (WHERE lang_code = 'it') AS it
      FROM (SELECT card_id, NULL AS lang_code, name FROM catalog.card UNION ALL SELECT card_id, lang_code, name FROM catalog.card_i18n) n GROUP BY card_id),
  printed AS ( -- what is on the card: its codes, and a name that is not the usual one
    SELECT p.printing_id, catalog.plain(split_part(p.collector_number, '/', 1)) AS number, string_agg(DISTINCT replace(x.code, '-', ' '), ' ') AS codes,
           string_agg(DISTINCT regexp_replace(x.code, '[^a-z0-9]', '', 'g'), E'\r') AS bare,
           string_agg(DISTINCT replace(catalog.plain(i.printed_name), '-', ' '), E'\t') FILTER (WHERE i.printed_name IS DISTINCT FROM t.name) AS other_name
      FROM catalog.printing p LEFT JOIN catalog.printing_i18n i USING (printing_id) LEFT JOIN catalog.card_i18n t ON t.card_id = p.card_id AND t.lang_code = i.lang_code
      CROSS JOIN LATERAL (VALUES (catalog.plain(split_part(p.collector_number, '/', 1))), (catalog.plain(split_part(i.printed_code, '/', 1)))) x (code)
     WHERE x.code IS NOT NULL GROUP BY p.printing_id),
  set_names AS (
    SELECT s.set_id, string_agg(DISTINCT catalog.plain(t.name), ' ') AS every_name FROM catalog.card_set s LEFT JOIN catalog.card_set_i18n t USING (set_id) GROUP BY s.set_id),
  fresh AS (
    SELECT p.printing_id, p.game_id, p.retired_on IS NOT NULL AS is_retired,
           concat(E'\t', n.every_name, E'\t', k.other_name || E'\t', ' ', k.codes, E' \n\r', k.bare, E'\r',
             CASE WHEN g.code <> 'yugioh' THEN concat(k.number || '/' || s.card_count_official || E'\r', -- for a word with the total, "012/91" and "012/091"
               CASE WHEN length(s.card_count_official::text) < length(k.number) THEN k.number || '/' || lpad(s.card_count_official::text, length(k.number), '0') || E'\r' END) END,
             E'\f ', catalog.plain(s.code), E' \r', -- from here on what has the code of the expansion, and "mew012"
             CASE WHEN g.code <> 'yugioh' THEN regexp_replace(catalog.plain(concat(s.code, k.number)), '[^a-z0-9]', '', 'g') || E'\r' END) AS words,
           concat_ws(' ', catalog.plain(s.name), sn.every_name, catalog.plain(r.name), catalog.plain(p.artist)) AS details,
           catalog.sort_key(c.name) COLLATE "C" AS order_en, catalog.sort_key(coalesce(n.it, c.name)) COLLATE "C" AS order_it, catalog.sort_key(p.collector_number) COLLATE "C" AS order_number
      FROM catalog.printing p JOIN catalog.game g USING (game_id) JOIN catalog.card c USING (card_id) JOIN catalog.card_set s USING (set_id)
      JOIN names n USING (card_id) JOIN printed k USING (printing_id) JOIN set_names sn USING (set_id) LEFT JOIN catalog.rarity r USING (rarity_id)
     WHERE EXISTS (SELECT 1 FROM catalog.printing_variant v WHERE v.printing_id = p.printing_id)) -- without a version nobody can own it
  MERGE INTO catalog.printing_search old USING fresh new ON old.printing_id = new.printing_id
  WHEN MATCHED AND (old.game_id, old.is_retired, old.words, old.details, old.order_en, old.order_it, old.order_number)
    IS DISTINCT FROM (new.game_id, new.is_retired, new.words, new.details, new.order_en, new.order_it, new.order_number) THEN
    UPDATE SET game_id = new.game_id, is_retired = new.is_retired, words = new.words, details = new.details, order_en = new.order_en, order_it = new.order_it, order_number = new.order_number
  WHEN NOT MATCHED THEN INSERT VALUES (new.printing_id, new.game_id, new.is_retired, new.words, new.details, new.order_en, new.order_it, new.order_number)
  WHEN NOT MATCHED BY SOURCE THEN DELETE;
  GET DIAGNOSTICS changed = ROW_COUNT;
  PERFORM gin_clean_pending_list('catalog.printing_search_words_idx'); -- or the next searches would read the new lines one by one
  ANALYZE catalog.printing_search;
  RETURN changed;
END $$;


--
-- Name: sort_key(text); Type: FUNCTION; Schema: catalog; Owner: -
--

CREATE FUNCTION catalog.sort_key(t text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    RETURN regexp_replace(regexp_replace(catalog.plain(t), '(\d+)'::text, '0000000\1'::text, 'g'::text), '\d*(\d{8})'::text, '\1'::text, 'g'::text);


--
-- Name: convert(numeric, character, character, date); Type: FUNCTION; Schema: market; Owner: -
--

CREATE FUNCTION market.convert(p_amount numeric, p_from character, p_to character, p_day date) RETURNS numeric
    LANGUAGE sql STABLE
    AS $$
  SELECT CASE WHEN p_from = p_to THEN p_amount ELSE p_amount
    / CASE WHEN p_from = 'EUR' THEN 1 ELSE (SELECT rate FROM market.exchange_rate WHERE base='EUR' AND quote=p_from AND rate_on<=p_day ORDER BY rate_on DESC LIMIT 1) END
    * CASE WHEN p_to   = 'EUR' THEN 1 ELSE (SELECT rate FROM market.exchange_rate WHERE base='EUR' AND quote=p_to   AND rate_on<=p_day ORDER BY rate_on DESC LIMIT 1) END
  END
$$;


--
-- Name: price_on(bigint, date, character, smallint); Type: FUNCTION; Schema: market; Owner: -
--

CREATE FUNCTION market.price_on(p_variant bigint, p_day date, p_currency character, p_preferred_source smallint) RETURNS numeric
    LANGUAGE sql STABLE
    AS $$
  SELECT round(market.convert(pc.reference_price, pc.currency, p_currency, p_day), 2)
    FROM market.price_current pc
   WHERE pc.variant_id = p_variant AND pc.captured_on = p_day
     AND pc.lang_code IS NULL AND pc.condition_code IS NULL
   ORDER BY (pc.source_id = p_preferred_source) DESC NULLS LAST, pc.source_id
   LIMIT 1
$$;


--
-- Name: after_holding_change(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.after_holding_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM portfolio.collection_item i
               JOIN portfolio.collection c USING (collection_id)
               JOIN catalog.printing_variant v ON v.variant_id = NEW.variant_id
               JOIN catalog.printing p USING (printing_id)
              WHERE i.holding_id = NEW.holding_id AND (p.game_id <> c.game_id OR p.set_id <> c.followed_set_id
                 OR (c.custom_set_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM portfolio.custom_set_card s
                      WHERE s.custom_set_id = c.custom_set_id AND s.printing_id = p.printing_id)))) THEN
    RAISE EXCEPTION 'the card is in a collection that does not accept it'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'collection_content_ck';
  END IF;
  PERFORM portfolio.move_pocket(collection_id, OLD.variant_id, NEW.variant_id) FROM portfolio.collection_item WHERE holding_id = NEW.holding_id;
  PERFORM portfolio.mark_value_due(NEW.user_id, (SELECT min(occurred_on) FROM portfolio.movement WHERE holding_id = NEW.holding_id));
  RETURN NULL;
END $$;


--
-- Name: after_item_moved(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.after_item_moved() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM portfolio.move_pocket(OLD.collection_id, a.variant_id, CASE WHEN NEW.collection_id = OLD.collection_id THEN b.variant_id END)
     FROM portfolio.holding a, portfolio.holding b WHERE a.holding_id = OLD.holding_id AND b.holding_id = NEW.holding_id;
  RETURN NULL;
END $$;


--
-- Name: apply_allocation(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.apply_allocation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP IN ('DELETE','UPDATE') THEN
    UPDATE portfolio.holding SET allocated = allocated - OLD.quantity WHERE holding_id = OLD.holding_id;
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN
    UPDATE portfolio.holding SET allocated = allocated + NEW.quantity WHERE holding_id = NEW.holding_id;
  END IF;
  RETURN NULL;
END $$;


--
-- Name: apply_movement(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.apply_movement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_holding bigint := coalesce(NEW.holding_id, OLD.holding_id);
  v_user    bigint;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.holding_id <> OLD.holding_id THEN
    RAISE EXCEPTION 'a movement cannot change holding: delete it and create a new one';
  END IF;
  -- a new price, kind or note does not touch copies or value
  IF TG_OP = 'UPDATE' AND (NEW.delta, NEW.occurred_on, NEW.import_batch_id) IS NOT DISTINCT FROM (OLD.delta, OLD.occurred_on, OLD.import_batch_id) THEN
    RETURN NULL;
  END IF;
  IF NEW.occurred_on > current_date THEN
    RAISE EXCEPTION 'a movement cannot be in the future'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'movement_not_future_ck';
  END IF;
  SELECT user_id INTO v_user FROM portfolio.holding WHERE holding_id = v_holding;
  IF NOT FOUND THEN RETURN NULL; END IF; -- the whole holding is being deleted
  IF NEW.import_batch_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM portfolio.import_batch b WHERE b.import_batch_id = NEW.import_batch_id AND b.user_id = v_user) THEN
    RAISE EXCEPTION 'holding and import have a different owner'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'movement_import_owner_ck';
  END IF;
  PERFORM portfolio.mark_value_due(v_user, least(NEW.occurred_on, OLD.occurred_on));
  IF EXISTS (SELECT 1 FROM (SELECT sum(sum(delta)) OVER (ORDER BY occurred_on) AS copies
                              FROM portfolio.movement WHERE holding_id = v_holding GROUP BY occurred_on) AS days
              WHERE copies < 0) THEN
    RAISE EXCEPTION 'on some day there would be fewer than zero copies'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'movement_balance_ck';
  END IF;
  UPDATE portfolio.holding
     SET quantity = (SELECT coalesce(sum(delta), 0) FROM portfolio.movement WHERE holding_id = v_holding)
   WHERE holding_id = v_holding;
  RETURN NULL;
END $$;


--
-- Name: before_holding_delete(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.before_holding_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM portfolio.mark_value_due(OLD.user_id, (SELECT min(occurred_on) FROM portfolio.movement WHERE holding_id = OLD.holding_id));
  RETURN OLD;
END $$;


--
-- Name: check_collection_change(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.check_collection_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM portfolio.collection_item i
               JOIN portfolio.holding h USING (holding_id)
               JOIN catalog.printing_variant v USING (variant_id)
               JOIN catalog.printing p USING (printing_id)
              WHERE i.collection_id = NEW.collection_id
                AND (h.user_id <> NEW.user_id OR p.game_id <> NEW.game_id OR p.set_id <> NEW.followed_set_id
                  OR (NEW.custom_set_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM portfolio.custom_set_card s
                       WHERE s.custom_set_id = NEW.custom_set_id AND s.printing_id = p.printing_id)))) THEN
    RAISE EXCEPTION 'the collection contains cards of another owner, game or set'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'collection_content_ck';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: check_collection_item(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.check_collection_item() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM 1
    FROM portfolio.collection c
    JOIN portfolio.holding h ON h.holding_id = NEW.holding_id AND h.user_id = c.user_id
    JOIN catalog.printing_variant v ON v.variant_id = h.variant_id
    JOIN catalog.printing p ON p.printing_id = v.printing_id
   WHERE c.collection_id = NEW.collection_id
     AND (c.game_id IS NULL OR c.game_id = p.game_id)
     AND (c.followed_set_id IS NULL OR c.followed_set_id = p.set_id)
     AND (c.custom_set_id IS NULL OR EXISTS (SELECT 1 FROM portfolio.custom_set_card s
           WHERE s.custom_set_id = c.custom_set_id AND s.printing_id = p.printing_id));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'holding and collection have a different owner, game or set'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'collection_content_ck';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: check_custom_set_change(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.check_custom_set_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM portfolio.collection c
               JOIN portfolio.collection_item i USING (collection_id)
               JOIN portfolio.holding h USING (holding_id)
               JOIN catalog.printing_variant v USING (variant_id)
              WHERE c.custom_set_id IN (SELECT custom_set_id FROM gone)
                AND NOT EXISTS (SELECT 1 FROM portfolio.custom_set_card s
                                 WHERE s.custom_set_id = c.custom_set_id AND s.printing_id = v.printing_id
                                OFFSET 0)) THEN -- OFFSET 0: one search by key for each card, fast also without statistics
    RAISE EXCEPTION 'a collection that completes the set contains this card'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'collection_content_ck';
  END IF;
  RETURN NULL;
END $$;


--
-- Name: check_pocket(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.check_pocket() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM portfolio.holding h
                  WHERE h.variant_id = NEW.variant_id
                    AND EXISTS (SELECT 1 FROM portfolio.collection_item i
                                 WHERE i.collection_id = NEW.collection_id AND i.holding_id = h.holding_id
                                OFFSET 0)) THEN -- OFFSET 0: one search by key for each row, fast also without statistics
    RAISE EXCEPTION 'the collection has no copy of this card'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'binder_pocket_content_ck';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: empty_pockets(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.empty_pockets() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  DELETE FROM portfolio.binder_pocket b
   WHERE b.collection_id IN (SELECT collection_id FROM gone)
     AND NOT EXISTS (SELECT 1 FROM portfolio.holding h
                      WHERE h.variant_id = b.variant_id
                        AND EXISTS (SELECT 1 FROM portfolio.collection_item i
                                     WHERE i.collection_id = b.collection_id AND i.holding_id = h.holding_id
                                    OFFSET 0)
                     OFFSET 0); -- as in check_pocket
  RETURN NULL;
END $$;


--
-- Name: fire_price_alerts(date); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.fire_price_alerts(p_day date) RETURNS integer
    LANGUAGE sql
    AS $$
  WITH alert_prices AS (
    SELECT a.price_alert_id, a.variant_id, a.currency, market.price_on(a.variant_id, p_day, a.currency, u.price_source_id) AS value
      FROM portfolio.price_alert a
      JOIN portfolio.app_user u USING (user_id)
     WHERE a.is_active AND u.deleted_at IS NULL
  ), alerts AS (
    UPDATE portfolio.price_alert a
       SET is_active = false, triggered_on = p_day, triggered_price = p.value, read_at = NULL
      FROM alert_prices p
     WHERE p.price_alert_id = a.price_alert_id AND a.is_active
       AND (a.variant_id, a.currency) = (p.variant_id, p.currency) -- not changed in the meantime
       AND CASE a.direction WHEN 'above' THEN p.value >= a.threshold ELSE p.value <= a.threshold END
    RETURNING 1
  ), wish_prices AS ( -- without a chosen variant the cheapest one counts
    SELECT w.wishlist_item_id, w.printing_id, w.variant_id, w.currency,
           min(market.price_on(v.variant_id, p_day, w.currency, u.price_source_id)) AS value
      FROM portfolio.wishlist_item w
      JOIN portfolio.app_user u USING (user_id)
      JOIN catalog.printing_variant v ON v.printing_id = w.printing_id AND (w.variant_id IS NULL OR v.variant_id = w.variant_id)
     WHERE w.max_price IS NOT NULL AND w.triggered_on IS NULL AND u.deleted_at IS NULL
     GROUP BY w.wishlist_item_id
  ), wishes AS (
    UPDATE portfolio.wishlist_item w
       SET triggered_on = p_day, triggered_price = p.value, read_at = NULL
      FROM wish_prices p
     WHERE p.wishlist_item_id = w.wishlist_item_id AND w.triggered_on IS NULL AND p.value <= w.max_price
       AND (w.printing_id, w.variant_id, w.currency) IS NOT DISTINCT FROM (p.printing_id, p.variant_id, p.currency)
    RETURNING 1)
  SELECT ((SELECT count(*) FROM alerts) + (SELECT count(*) FROM wishes))::int;
$$;


--
-- Name: mark_value_due(bigint, date); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.mark_value_due(p_user bigint, p_day date) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE v_due date;
BEGIN
  -- the lock makes the changes of one user wait for each other
  SELECT value_due_from INTO v_due FROM portfolio.app_user WHERE user_id = p_user FOR NO KEY UPDATE;
  IF p_day < v_due THEN
    UPDATE portfolio.app_user SET value_due_from = p_day WHERE user_id = p_user;
  END IF;
END $$;


--
-- Name: move_pocket(bigint, bigint, bigint); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.move_pocket(p_collection bigint, p_from bigint, p_to bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF p_from = p_to OR EXISTS (SELECT 1 FROM portfolio.holding h
                               WHERE h.variant_id = p_from
                                 AND EXISTS (SELECT 1 FROM portfolio.collection_item i
                                              WHERE i.collection_id = p_collection AND i.holding_id = h.holding_id
                                             OFFSET 0)) THEN -- OFFSET 0: as in check_pocket
    RETURN;
  END IF;
  IF p_to IS NULL OR EXISTS (SELECT 1 FROM portfolio.binder_pocket WHERE collection_id = p_collection AND variant_id = p_to) THEN
    DELETE FROM portfolio.binder_pocket WHERE collection_id = p_collection AND variant_id = p_from;
  ELSE
    UPDATE portfolio.binder_pocket SET variant_id = p_to WHERE collection_id = p_collection AND variant_id = p_from;
  END IF;
END $$;


--
-- Name: refresh_value(bigint, date); Type: PROCEDURE; Schema: portfolio; Owner: -
--

CREATE PROCEDURE portfolio.refresh_value(IN p_user bigint, IN p_until date)
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_first date := (SELECT min(captured_on) FROM market.price_history);
  v_day   date := (SELECT greatest(value_running_from, coalesce(v_first, p_until)) FROM portfolio.app_user
                    WHERE user_id = p_user AND value_running_from IS NOT NULL);
BEGIN
  -- the days before the first saved price are not computed: after a corrected link they can still hold old values
  PERFORM 1 FROM portfolio.app_user WHERE user_id = p_user FOR NO KEY UPDATE;
  DELETE FROM portfolio.value_daily d USING portfolio.app_user u
   WHERE u.user_id = p_user AND d.user_id = p_user AND d.day >= u.value_running_from AND d.day < v_day;
  WHILE v_day <= p_until LOOP
    -- the same lock as the app: changes of this user wait for the end of the day being computed
    PERFORM 1 FROM portfolio.app_user WHERE user_id = p_user FOR NO KEY UPDATE;
    EXIT WHEN NOT FOUND; -- the account was removed for good in the meantime
    PERFORM portfolio.snapshot_value(p_user, v_day);
    v_day := v_day + 1;
    UPDATE portfolio.app_user SET value_running_from = v_day WHERE user_id = p_user;
    COMMIT;
  END LOOP;
  UPDATE portfolio.app_user SET value_running_from = NULL WHERE user_id = p_user;
END $$;


--
-- Name: refuse_open_account_delete(); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.refuse_open_account_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'the account is still open'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'open_account_ck';
END $$;


--
-- Name: snapshot_value(bigint, date); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.snapshot_value(p_user bigint, p_day date) RETURNS void
    LANGUAGE sql
    AS $$
  DELETE FROM portfolio.value_daily WHERE user_id = p_user AND day = p_day;
  INSERT INTO portfolio.value_daily (user_id, game_id, day, cards, priced_cards, total_value)
  SELECT u.user_id, p.game_id, p_day, sum(q.qty),
         coalesce(sum(q.qty) FILTER (WHERE pr.value IS NOT NULL), 0),
         coalesce(round(sum(q.qty * pr.value), 2), 0)
    FROM portfolio.app_user u
    JOIN portfolio.holding h USING (user_id)
    JOIN catalog.printing_variant v USING (variant_id)
    JOIN catalog.printing p USING (printing_id)
    CROSS JOIN LATERAL (SELECT coalesce(sum(m.delta), 0)::int AS qty FROM portfolio.movement m
                         WHERE m.holding_id = h.holding_id AND m.occurred_on <= p_day) q
    LEFT JOIN LATERAL (
      SELECT market.convert(ph.reference_price, ph.currency, 'EUR', p_day) AS value
        FROM market.price_history ph
       WHERE ph.variant_id = h.variant_id AND ph.captured_on <= p_day AND ph.captured_on > p_day - 60
         AND (ph.lang_code IS NULL OR ph.lang_code = h.lang_code)
         AND (ph.condition_code IS NULL OR ph.condition_code = h.condition_code)
       ORDER BY (ph.source_id = u.price_source_id) DESC NULLS LAST, ph.captured_on DESC,
                ph.lang_code NULLS LAST, ph.condition_code NULLS LAST, ph.source_id, ph.currency
       LIMIT 1) pr ON true
   WHERE u.user_id = p_user AND q.qty > 0
   GROUP BY u.user_id, p.game_id;
$$;


--
-- Name: start_value_refresh(bigint, date); Type: FUNCTION; Schema: portfolio; Owner: -
--

CREATE FUNCTION portfolio.start_value_refresh(p_user bigint, p_until date) RETURNS date
    LANGUAGE sql
    AS $$
  UPDATE portfolio.app_user
     SET value_running_from = least(value_running_from, value_due_from), value_due_from = greatest(value_due_from, p_until + 1)
   WHERE user_id = p_user
  RETURNING value_running_from;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: credential; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.credential (
    user_id bigint NOT NULL,
    password_hash text NOT NULL,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    failed_attempts integer DEFAULT 0 NOT NULL,
    blocked_until timestamp with time zone,
    CONSTRAINT credential_failed_attempts_check CHECK ((failed_attempts >= 0)),
    CONSTRAINT credential_password_hash_check CHECK ((password_hash ~ '^\$argon2id\$v=19\$m=[0-9]+,t=[0-9]+,p=[0-9]+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$'::text))
);


--
-- Name: registration; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.registration (
    only_row boolean DEFAULT true NOT NULL,
    is_open boolean DEFAULT true NOT NULL,
    seen_until timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT registration_only_row_check CHECK (only_row)
);


--
-- Name: session; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.session (
    token_hash bytea NOT NULL,
    user_id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    browser text,
    system text,
    CONSTRAINT session_browser_check CHECK (((browser <> ''::text) AND (length(browser) <= 40))),
    CONSTRAINT session_check CHECK ((expires_at > created_at)),
    CONSTRAINT session_system_check CHECK (((system <> ''::text) AND (length(system) <= 40))),
    CONSTRAINT session_token_hash_check CHECK ((octet_length(token_hash) = 32))
);


--
-- Name: card; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.card (
    card_id bigint NOT NULL,
    game_id smallint NOT NULL,
    name text NOT NULL,
    type_line text,
    attributes jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT card_attributes_check CHECK ((jsonb_typeof(attributes) = 'object'::text))
);


--
-- Name: card_card_id_seq; Type: SEQUENCE; Schema: catalog; Owner: -
--

ALTER TABLE catalog.card ALTER COLUMN card_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME catalog.card_card_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: card_i18n; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.card_i18n (
    card_id bigint NOT NULL,
    lang_code text NOT NULL,
    name text NOT NULL,
    type_line text,
    rules_text text,
    attributes jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT card_i18n_attributes_check CHECK ((jsonb_typeof(attributes) = 'object'::text))
);


--
-- Name: card_ref; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.card_ref (
    source_id smallint NOT NULL,
    external_id text NOT NULL,
    card_id bigint NOT NULL
);


--
-- Name: card_set; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.card_set (
    set_id bigint NOT NULL,
    game_id smallint NOT NULL,
    region text DEFAULT 'intl'::text NOT NULL,
    slug text NOT NULL,
    code text,
    name text NOT NULL,
    set_type text,
    series_name text,
    parent_set_id bigint,
    released_on date,
    card_count integer,
    card_count_official integer,
    is_digital boolean DEFAULT false NOT NULL,
    icon_url text,
    logo_url text,
    attributes jsonb DEFAULT '{}'::jsonb NOT NULL,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT card_set_attributes_check CHECK ((jsonb_typeof(attributes) = 'object'::text)),
    CONSTRAINT card_set_card_count_check CHECK ((card_count >= 0)),
    CONSTRAINT card_set_card_count_official_check CHECK ((card_count_official >= 0)),
    CONSTRAINT card_set_region_check CHECK ((region = ANY (ARRAY['intl'::text, 'asia'::text])))
);


--
-- Name: card_set_i18n; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.card_set_i18n (
    set_id bigint NOT NULL,
    lang_code text NOT NULL,
    name text NOT NULL,
    local_code text,
    released_on date,
    logo_url text
);


--
-- Name: card_set_set_id_seq; Type: SEQUENCE; Schema: catalog; Owner: -
--

ALTER TABLE catalog.card_set ALTER COLUMN set_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME catalog.card_set_set_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: finish; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.finish (
    code text NOT NULL,
    name text NOT NULL,
    CONSTRAINT finish_code_check CHECK ((code ~ '^[a-z0-9_]+$'::text))
);


--
-- Name: game; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.game (
    game_id smallint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    CONSTRAINT game_code_check CHECK ((code ~ '^[a-z0-9_]+$'::text))
);


--
-- Name: game_game_id_seq; Type: SEQUENCE; Schema: catalog; Owner: -
--

ALTER TABLE catalog.game ALTER COLUMN game_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME catalog.game_game_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: language; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.language (
    lang_code text NOT NULL,
    name_native text NOT NULL,
    is_ui boolean DEFAULT false NOT NULL,
    CONSTRAINT language_lang_code_check CHECK ((lang_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'::text))
);


--
-- Name: printing; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.printing (
    printing_id bigint NOT NULL,
    game_id smallint NOT NULL,
    card_id bigint NOT NULL,
    set_id bigint NOT NULL,
    rarity_id integer,
    collector_number text NOT NULL,
    art_key text DEFAULT ''::text NOT NULL,
    artist text,
    released_on date,
    retired_on date,
    attributes jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT printing_attributes_check CHECK ((jsonb_typeof(attributes) = 'object'::text))
);


--
-- Name: printing_i18n; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.printing_i18n (
    printing_id bigint NOT NULL,
    lang_code text NOT NULL,
    printed_code text,
    printed_name text,
    image_small_url text,
    image_large_url text
);


--
-- Name: printing_printing_id_seq; Type: SEQUENCE; Schema: catalog; Owner: -
--

ALTER TABLE catalog.printing ALTER COLUMN printing_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME catalog.printing_printing_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: printing_ref; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.printing_ref (
    source_id smallint NOT NULL,
    external_id text NOT NULL,
    printing_id bigint NOT NULL,
    lang_code text
);


--
-- Name: printing_search; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.printing_search (
    printing_id bigint NOT NULL,
    game_id smallint NOT NULL,
    is_retired boolean NOT NULL,
    words text NOT NULL,
    details text NOT NULL,
    order_en text NOT NULL COLLATE pg_catalog."C",
    order_it text NOT NULL COLLATE pg_catalog."C",
    order_number text NOT NULL COLLATE pg_catalog."C"
);


--
-- Name: printing_variant; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.printing_variant (
    variant_id bigint NOT NULL,
    printing_id bigint NOT NULL,
    finish text DEFAULT 'normal'::text NOT NULL,
    edition text DEFAULT 'none'::text NOT NULL,
    detail text DEFAULT ''::text NOT NULL,
    size text DEFAULT 'standard'::text NOT NULL,
    attributes jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_manual boolean DEFAULT false NOT NULL,
    CONSTRAINT printing_variant_attributes_check CHECK ((jsonb_typeof(attributes) = 'object'::text)),
    CONSTRAINT printing_variant_edition_check CHECK ((edition = ANY (ARRAY['none'::text, 'unlimited'::text, 'first'::text, 'limited'::text]))),
    CONSTRAINT printing_variant_size_check CHECK ((size = ANY (ARRAY['standard'::text, 'jumbo'::text])))
);


--
-- Name: printing_variant_variant_id_seq; Type: SEQUENCE; Schema: catalog; Owner: -
--

ALTER TABLE catalog.printing_variant ALTER COLUMN variant_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME catalog.printing_variant_variant_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: rarity; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.rarity (
    rarity_id integer NOT NULL,
    game_id smallint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    sort_order smallint
);


--
-- Name: rarity_rarity_id_seq; Type: SEQUENCE; Schema: catalog; Owner: -
--

ALTER TABLE catalog.rarity ALTER COLUMN rarity_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME catalog.rarity_rarity_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: set_ref; Type: TABLE; Schema: catalog; Owner: -
--

CREATE TABLE catalog.set_ref (
    source_id smallint NOT NULL,
    external_id text NOT NULL,
    set_id bigint NOT NULL
);


--
-- Name: source; Type: TABLE; Schema: ingest; Owner: -
--

CREATE TABLE ingest.source (
    source_id smallint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    base_url text,
    terms_url text,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: source_source_id_seq; Type: SEQUENCE; Schema: ingest; Owner: -
--

ALTER TABLE ingest.source ALTER COLUMN source_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME ingest.source_source_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: sync_run; Type: TABLE; Schema: ingest; Owner: -
--

CREATE TABLE ingest.sync_run (
    sync_run_id bigint NOT NULL,
    source_id smallint,
    job text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    status text DEFAULT 'running'::text NOT NULL,
    source_version text,
    stats jsonb DEFAULT '{}'::jsonb NOT NULL,
    error text,
    CONSTRAINT sync_run_check CHECK (((finished_at IS NULL) OR (finished_at >= started_at))),
    CONSTRAINT sync_run_job_check CHECK ((job = ANY (ARRAY['sets'::text, 'cards'::text, 'prices'::text, 'rates'::text, 'migrations'::text, 'value'::text, 'alerts'::text, 'notices'::text, 'cleanup'::text, 'backup'::text, 'restore_test'::text]))),
    CONSTRAINT sync_run_source_ck CHECK (((source_id IS NULL) = (job = ANY (ARRAY['value'::text, 'alerts'::text, 'notices'::text, 'cleanup'::text, 'backup'::text, 'restore_test'::text])))),
    CONSTRAINT sync_run_stats_check CHECK ((jsonb_typeof(stats) = 'object'::text)),
    CONSTRAINT sync_run_status_check CHECK ((status = ANY (ARRAY['running'::text, 'ok'::text, 'partial'::text, 'failed'::text])))
);


--
-- Name: sync_run_sync_run_id_seq; Type: SEQUENCE; Schema: ingest; Owner: -
--

ALTER TABLE ingest.sync_run ALTER COLUMN sync_run_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME ingest.sync_run_sync_run_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: card_condition; Type: TABLE; Schema: market; Owner: -
--

CREATE TABLE market.card_condition (
    condition_code text NOT NULL,
    name text NOT NULL,
    sort_order smallint NOT NULL
);


--
-- Name: exchange_rate; Type: TABLE; Schema: market; Owner: -
--

CREATE TABLE market.exchange_rate (
    rate_on date NOT NULL,
    base character(3) NOT NULL,
    quote character(3) NOT NULL,
    rate numeric(18,8) NOT NULL,
    CONSTRAINT exchange_rate_rate_check CHECK ((rate > (0)::numeric))
);


--
-- Name: price_current; Type: TABLE; Schema: market; Owner: -
--

CREATE TABLE market.price_current (
    variant_id bigint NOT NULL,
    source_id smallint NOT NULL,
    currency character(3) NOT NULL,
    lang_code text,
    condition_code text,
    metric text NOT NULL,
    reference_price numeric(12,2) NOT NULL,
    metrics jsonb DEFAULT '{}'::jsonb NOT NULL,
    captured_on date NOT NULL,
    CONSTRAINT price_current_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT price_current_metrics_check CHECK ((jsonb_typeof(metrics) = 'object'::text)),
    CONSTRAINT price_current_reference_price_check CHECK ((reference_price > (0)::numeric))
);


--
-- Name: price_history; Type: TABLE; Schema: market; Owner: -
--

CREATE TABLE market.price_history (
    variant_id bigint NOT NULL,
    source_id smallint NOT NULL,
    captured_on date NOT NULL,
    currency character(3) NOT NULL,
    lang_code text,
    condition_code text,
    metric text NOT NULL,
    reference_price numeric(12,2) NOT NULL,
    CONSTRAINT price_history_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT price_history_reference_price_check CHECK ((reference_price > (0)::numeric))
);


--
-- Name: product_ref; Type: TABLE; Schema: market; Owner: -
--

CREATE TABLE market.product_ref (
    source_id smallint NOT NULL,
    external_id text NOT NULL,
    variant_id bigint NOT NULL
);


--
-- Name: app_user; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.app_user (
    user_id bigint NOT NULL,
    username text NOT NULL,
    ui_lang text DEFAULT 'en'::text NOT NULL,
    default_card_lang text DEFAULT 'it'::text NOT NULL,
    default_condition text DEFAULT 'NM'::text NOT NULL,
    currency character(3) DEFAULT 'EUR'::bpchar NOT NULL,
    price_source_id smallint,
    keep_copies smallint DEFAULT 1 NOT NULL,
    ui_settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    calendar_token uuid,
    value_due_from date DEFAULT CURRENT_DATE NOT NULL,
    value_running_from date,
    is_admin boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT admin_delete_ck CHECK (((NOT is_admin) OR (deleted_at IS NULL))),
    CONSTRAINT app_user_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT app_user_keep_copies_check CHECK ((keep_copies >= 1)),
    CONSTRAINT app_user_ui_settings_check CHECK ((jsonb_typeof(ui_settings) = 'object'::text)),
    CONSTRAINT app_user_username_check CHECK ((username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$'::text)),
    CONSTRAINT deleted_calendar_ck CHECK (((deleted_at IS NULL) OR (calendar_token IS NULL)))
);


--
-- Name: app_user_user_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.app_user ALTER COLUMN user_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.app_user_user_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: binder_pocket; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.binder_pocket (
    collection_id bigint NOT NULL,
    page smallint NOT NULL,
    pocket smallint NOT NULL,
    variant_id bigint NOT NULL,
    CONSTRAINT binder_pocket_page_check CHECK ((page >= 1)),
    CONSTRAINT binder_pocket_pocket_check CHECK (((pocket >= 1) AND (pocket <= 9)))
);


--
-- Name: change; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.change (
    user_id bigint NOT NULL,
    change_id uuid NOT NULL,
    operation text NOT NULL,
    before jsonb DEFAULT '{}'::jsonb NOT NULL,
    answer jsonb,
    made_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    undone_at timestamp with time zone,
    CONSTRAINT change_before_check CHECK ((jsonb_typeof(before) = 'object'::text))
);


--
-- Name: collection; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.collection (
    collection_id bigint NOT NULL,
    user_id bigint NOT NULL,
    game_id smallint,
    name text NOT NULL,
    description text,
    hue smallint,
    place_id bigint,
    followed_set_id bigint,
    custom_set_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT collection_custom_set_ck CHECK (((custom_set_id IS NULL) OR (game_id IS NULL))),
    CONSTRAINT collection_followed_set_ck CHECK (((followed_set_id IS NULL) OR (game_id IS NOT NULL))),
    CONSTRAINT collection_hue_check CHECK (((hue >= 0) AND (hue <= 360))),
    CONSTRAINT collection_name_check CHECK ((btrim(name) <> ''::text))
);


--
-- Name: collection_collection_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.collection ALTER COLUMN collection_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.collection_collection_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: collection_item; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.collection_item (
    collection_id bigint NOT NULL,
    holding_id bigint NOT NULL,
    quantity integer NOT NULL,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT collection_item_quantity_check CHECK ((quantity > 0))
);


--
-- Name: custom_set; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.custom_set (
    custom_set_id bigint NOT NULL,
    user_id bigint NOT NULL,
    name text NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT custom_set_name_check CHECK ((btrim(name) <> ''::text))
);


--
-- Name: custom_set_card; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.custom_set_card (
    custom_set_id bigint NOT NULL,
    printing_id bigint NOT NULL,
    "position" integer NOT NULL,
    CONSTRAINT custom_set_card_position_check CHECK (("position" > 0))
);


--
-- Name: custom_set_custom_set_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.custom_set ALTER COLUMN custom_set_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.custom_set_custom_set_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: holding; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.holding (
    holding_id bigint NOT NULL,
    user_id bigint NOT NULL,
    variant_id bigint NOT NULL,
    lang_code text NOT NULL,
    condition_code text NOT NULL,
    grading_company text,
    grade numeric(3,1),
    quantity integer DEFAULT 0 NOT NULL,
    allocated integer DEFAULT 0 NOT NULL,
    place_id bigint,
    place_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT holding_allocation_ck CHECK (((allocated >= 0) AND (allocated <= quantity))),
    CONSTRAINT holding_check CHECK (((grading_company IS NULL) = (grade IS NULL))),
    CONSTRAINT holding_quantity_check CHECK ((quantity >= 0))
);


--
-- Name: holding_photo; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.holding_photo (
    photo_id bigint NOT NULL,
    holding_id bigint NOT NULL,
    file_name text NOT NULL,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT holding_photo_file_name_check CHECK ((file_name ~ '^[a-z0-9-]+\.[a-z0-9]+$'::text))
);


--
-- Name: movement; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.movement (
    movement_id bigint NOT NULL,
    holding_id bigint NOT NULL,
    delta integer NOT NULL,
    kind text NOT NULL,
    occurred_on date DEFAULT CURRENT_DATE NOT NULL,
    unit_price numeric(12,2),
    currency character(3),
    note text,
    import_batch_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT movement_check CHECK (((unit_price IS NULL) = (currency IS NULL))),
    CONSTRAINT movement_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT movement_delta_check CHECK ((delta <> 0)),
    CONSTRAINT movement_kind_check CHECK ((kind = ANY (ARRAY['purchase'::text, 'pack'::text, 'trade'::text, 'gift'::text, 'sale'::text, 'loss'::text, 'correction'::text]))),
    CONSTRAINT movement_price_ck CHECK (((unit_price IS NULL) OR ((kind = 'purchase'::text) AND (delta > 0)))),
    CONSTRAINT movement_unit_price_check CHECK ((unit_price >= (0)::numeric))
);


--
-- Name: place; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.place (
    place_id bigint NOT NULL,
    user_id bigint NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    CONSTRAINT place_kind_check CHECK ((kind = ANY (ARRAY['box'::text, 'binder'::text, 'display'::text]))),
    CONSTRAINT place_name_check CHECK ((btrim(name) <> ''::text))
);


--
-- Name: holding_export; Type: VIEW; Schema: portfolio; Owner: -
--

CREATE VIEW portfolio.holding_export AS
 SELECT u.username AS user_name,
    g.code AS game,
    s.region AS set_region,
    s.slug AS set_slug,
    p.collector_number,
    c.name AS card_name,
    r.code AS rarity,
    p.art_key,
    v.finish,
    v.edition,
    v.detail,
    v.size,
    h.lang_code AS card_language,
    h.condition_code AS condition,
    h.grading_company,
    h.grade,
    h.quantity,
    l.name AS place,
    h.place_note,
    ( SELECT jsonb_object_agg(k.name, i.quantity) AS jsonb_object_agg
           FROM (portfolio.collection_item i
             JOIN portfolio.collection k USING (collection_id))
          WHERE (i.holding_id = h.holding_id)) AS collections,
    ( SELECT jsonb_agg(jsonb_build_object('date', m.occurred_on, 'delta', m.delta, 'kind', m.kind, 'unit_price', m.unit_price, 'currency', m.currency) ORDER BY m.occurred_on, m.movement_id) AS jsonb_agg
           FROM portfolio.movement m
          WHERE (m.holding_id = h.holding_id)) AS movements,
    ( SELECT jsonb_agg(f.file_name ORDER BY f.photo_id) AS jsonb_agg
           FROM portfolio.holding_photo f
          WHERE (f.holding_id = h.holding_id)) AS photos
   FROM ((((((((portfolio.holding h
     JOIN portfolio.app_user u USING (user_id))
     JOIN catalog.printing_variant v USING (variant_id))
     JOIN catalog.printing p USING (printing_id))
     JOIN catalog.card c USING (card_id))
     JOIN catalog.card_set s USING (set_id))
     JOIN catalog.game g ON ((g.game_id = p.game_id)))
     LEFT JOIN catalog.rarity r USING (rarity_id))
     LEFT JOIN portfolio.place l ON ((l.place_id = h.place_id)));


--
-- Name: holding_holding_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.holding ALTER COLUMN holding_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.holding_holding_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: holding_photo_photo_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.holding_photo ALTER COLUMN photo_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.holding_photo_photo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: import_batch; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.import_batch (
    import_batch_id bigint NOT NULL,
    user_id bigint NOT NULL,
    file_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: import_batch_import_batch_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.import_batch ALTER COLUMN import_batch_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.import_batch_import_batch_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: import_draft; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.import_draft (
    import_draft_id bigint NOT NULL,
    user_id bigint NOT NULL,
    file_name text,
    content text NOT NULL,
    separator text NOT NULL,
    has_header boolean NOT NULL,
    fields text[] NOT NULL,
    month_first boolean,
    default_day date NOT NULL,
    default_kind text NOT NULL,
    default_currency character(3) NOT NULL,
    import_batch_id bigint,
    turn integer DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT import_draft_default_currency_check CHECK ((default_currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT import_draft_default_kind_check CHECK ((default_kind = ANY (ARRAY['purchase'::text, 'pack'::text, 'trade'::text, 'gift'::text]))),
    CONSTRAINT import_draft_separator_check CHECK ((separator = ANY (ARRAY[';'::text, ','::text, '	'::text])))
);


--
-- Name: import_draft_import_draft_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.import_draft ALTER COLUMN import_draft_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.import_draft_import_draft_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: import_draft_row; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.import_draft_row (
    import_draft_id bigint NOT NULL,
    line integer NOT NULL,
    state text NOT NULL,
    raw jsonb NOT NULL,
    problems jsonb NOT NULL,
    doubt text,
    found_by text,
    candidates bigint[] NOT NULL,
    fitting integer NOT NULL,
    printing_id bigint,
    variant_id bigint,
    lang_code text NOT NULL,
    condition_code text NOT NULL,
    quantity integer NOT NULL,
    unit_price numeric(12,2),
    currency character(3),
    occurred_on date NOT NULL,
    kind text NOT NULL,
    CONSTRAINT import_draft_row_check CHECK ((fitting >= cardinality(candidates))),
    CONSTRAINT import_draft_row_check1 CHECK (((unit_price IS NULL) = (currency IS NULL))),
    CONSTRAINT import_draft_row_check2 CHECK (((unit_price IS NULL) OR (kind = 'purchase'::text))),
    CONSTRAINT import_draft_row_check3 CHECK (((state <> 'ready'::text) OR ((variant_id IS NOT NULL) AND (problems = '[]'::jsonb)))),
    CONSTRAINT import_draft_row_doubt_check CHECK ((doubt = ANY (ARRAY['many'::text, 'conflict'::text, 'code'::text]))),
    CONSTRAINT import_draft_row_found_by_check CHECK ((found_by = ANY (ARRAY['code'::text, 'name'::text]))),
    CONSTRAINT import_draft_row_kind_check CHECK ((kind = ANY (ARRAY['purchase'::text, 'pack'::text, 'trade'::text, 'gift'::text]))),
    CONSTRAINT import_draft_row_line_check CHECK ((line > 0)),
    CONSTRAINT import_draft_row_problems_check CHECK ((jsonb_typeof(problems) = 'array'::text)),
    CONSTRAINT import_draft_row_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT import_draft_row_raw_check CHECK ((jsonb_typeof(raw) = 'object'::text)),
    CONSTRAINT import_draft_row_state_check CHECK ((state = ANY (ARRAY['ready'::text, 'choose'::text, 'missing'::text, 'bad'::text]))),
    CONSTRAINT import_draft_row_unit_price_check CHECK ((unit_price >= (0)::numeric))
);


--
-- Name: movement_movement_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.movement ALTER COLUMN movement_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.movement_movement_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: place_place_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.place ALTER COLUMN place_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.place_place_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: price_alert; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.price_alert (
    price_alert_id bigint NOT NULL,
    user_id bigint NOT NULL,
    variant_id bigint NOT NULL,
    direction text NOT NULL,
    threshold numeric(12,2) NOT NULL,
    currency character(3) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    triggered_on date,
    triggered_price numeric(12,2),
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT price_alert_check CHECK (((triggered_on IS NULL) = (triggered_price IS NULL))),
    CONSTRAINT price_alert_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT price_alert_direction_check CHECK ((direction = ANY (ARRAY['above'::text, 'below'::text]))),
    CONSTRAINT price_alert_threshold_check CHECK ((threshold > (0)::numeric))
);


--
-- Name: price_alert_price_alert_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.price_alert ALTER COLUMN price_alert_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.price_alert_price_alert_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: saved_filter; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.saved_filter (
    saved_filter_id bigint NOT NULL,
    user_id bigint NOT NULL,
    name text NOT NULL,
    criteria jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT saved_filter_criteria_check CHECK ((jsonb_typeof(criteria) = 'object'::text)),
    CONSTRAINT saved_filter_name_check CHECK ((btrim(name) <> ''::text))
);


--
-- Name: saved_filter_saved_filter_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.saved_filter ALTER COLUMN saved_filter_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.saved_filter_saved_filter_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: set_notification; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.set_notification (
    user_id bigint NOT NULL,
    set_id bigint NOT NULL,
    kind text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone,
    CONSTRAINT set_notification_kind_check CHECK ((kind = ANY (ARRAY['announced'::text, 'released'::text])))
);


--
-- Name: set_reminder; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.set_reminder (
    user_id bigint NOT NULL,
    set_id bigint NOT NULL
);


--
-- Name: trade_exclusion; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.trade_exclusion (
    user_id bigint NOT NULL,
    variant_id bigint NOT NULL
);


--
-- Name: value_daily; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.value_daily (
    user_id bigint NOT NULL,
    game_id smallint NOT NULL,
    day date NOT NULL,
    cards integer NOT NULL,
    priced_cards integer NOT NULL,
    total_value numeric(14,2) NOT NULL,
    CONSTRAINT value_daily_cards_check CHECK ((cards >= 0)),
    CONSTRAINT value_daily_check CHECK (((priced_cards >= 0) AND (priced_cards <= cards)))
);


--
-- Name: wishlist_item; Type: TABLE; Schema: portfolio; Owner: -
--

CREATE TABLE portfolio.wishlist_item (
    wishlist_item_id bigint NOT NULL,
    user_id bigint NOT NULL,
    printing_id bigint NOT NULL,
    variant_id bigint,
    lang_code text,
    condition_code text,
    max_price numeric(12,2),
    currency character(3),
    kind text,
    paid_price numeric(12,2),
    paid_currency character(3),
    collection_id bigint,
    note text,
    triggered_on date,
    triggered_price numeric(12,2),
    read_at timestamp with time zone,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wishlist_item_check CHECK (((max_price IS NULL) = (currency IS NULL))),
    CONSTRAINT wishlist_item_check1 CHECK (((paid_price IS NULL) = (paid_currency IS NULL))),
    CONSTRAINT wishlist_item_check2 CHECK (((triggered_on IS NULL) = (triggered_price IS NULL))),
    CONSTRAINT wishlist_item_check3 CHECK (((triggered_on IS NULL) OR (max_price IS NOT NULL))),
    CONSTRAINT wishlist_item_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT wishlist_item_kind_check CHECK ((kind = ANY (ARRAY['purchase'::text, 'pack'::text, 'trade'::text, 'gift'::text]))),
    CONSTRAINT wishlist_item_max_price_check CHECK ((max_price > (0)::numeric)),
    CONSTRAINT wishlist_item_paid_currency_check CHECK ((paid_currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT wishlist_item_paid_price_check CHECK ((paid_price >= (0)::numeric))
);


--
-- Name: wishlist_item_wishlist_item_id_seq; Type: SEQUENCE; Schema: portfolio; Owner: -
--

ALTER TABLE portfolio.wishlist_item ALTER COLUMN wishlist_item_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME portfolio.wishlist_item_wishlist_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version character varying NOT NULL
);


--
-- Name: credential credential_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.credential
    ADD CONSTRAINT credential_pkey PRIMARY KEY (user_id);


--
-- Name: registration registration_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.registration
    ADD CONSTRAINT registration_pkey PRIMARY KEY (only_row);


--
-- Name: session session_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (token_hash);


--
-- Name: card card_card_id_game_id_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card
    ADD CONSTRAINT card_card_id_game_id_key UNIQUE (card_id, game_id);


--
-- Name: card_i18n card_i18n_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_i18n
    ADD CONSTRAINT card_i18n_pkey PRIMARY KEY (card_id, lang_code);


--
-- Name: card card_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card
    ADD CONSTRAINT card_pkey PRIMARY KEY (card_id);


--
-- Name: card_ref card_ref_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_ref
    ADD CONSTRAINT card_ref_pkey PRIMARY KEY (source_id, external_id);


--
-- Name: card_set card_set_game_id_region_slug_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_set
    ADD CONSTRAINT card_set_game_id_region_slug_key UNIQUE (game_id, region, slug);


--
-- Name: card_set_i18n card_set_i18n_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_set_i18n
    ADD CONSTRAINT card_set_i18n_pkey PRIMARY KEY (set_id, lang_code);


--
-- Name: card_set card_set_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_set
    ADD CONSTRAINT card_set_pkey PRIMARY KEY (set_id);


--
-- Name: card_set card_set_set_id_game_id_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_set
    ADD CONSTRAINT card_set_set_id_game_id_key UNIQUE (set_id, game_id);


--
-- Name: finish finish_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.finish
    ADD CONSTRAINT finish_pkey PRIMARY KEY (code);


--
-- Name: game game_code_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.game
    ADD CONSTRAINT game_code_key UNIQUE (code);


--
-- Name: game game_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.game
    ADD CONSTRAINT game_pkey PRIMARY KEY (game_id);


--
-- Name: language language_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.language
    ADD CONSTRAINT language_pkey PRIMARY KEY (lang_code);


--
-- Name: printing_i18n printing_i18n_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_i18n
    ADD CONSTRAINT printing_i18n_pkey PRIMARY KEY (printing_id, lang_code);


--
-- Name: printing printing_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing
    ADD CONSTRAINT printing_pkey PRIMARY KEY (printing_id);


--
-- Name: printing printing_printing_id_game_id_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing
    ADD CONSTRAINT printing_printing_id_game_id_key UNIQUE (printing_id, game_id);


--
-- Name: printing_ref printing_ref_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_ref
    ADD CONSTRAINT printing_ref_pkey PRIMARY KEY (source_id, external_id);


--
-- Name: printing_search printing_search_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_search
    ADD CONSTRAINT printing_search_pkey PRIMARY KEY (printing_id);


--
-- Name: printing printing_set_id_card_id_collector_number_rarity_id_art_key_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing
    ADD CONSTRAINT printing_set_id_card_id_collector_number_rarity_id_art_key_key UNIQUE NULLS NOT DISTINCT (set_id, card_id, collector_number, rarity_id, art_key);


--
-- Name: printing_variant printing_variant_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_variant
    ADD CONSTRAINT printing_variant_pkey PRIMARY KEY (variant_id);


--
-- Name: printing_variant printing_variant_printing_id_finish_edition_detail_size_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_variant
    ADD CONSTRAINT printing_variant_printing_id_finish_edition_detail_size_key UNIQUE (printing_id, finish, edition, detail, size);


--
-- Name: printing_variant printing_variant_variant_id_printing_id_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_variant
    ADD CONSTRAINT printing_variant_variant_id_printing_id_key UNIQUE (variant_id, printing_id);


--
-- Name: rarity rarity_game_id_code_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.rarity
    ADD CONSTRAINT rarity_game_id_code_key UNIQUE (game_id, code);


--
-- Name: rarity rarity_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.rarity
    ADD CONSTRAINT rarity_pkey PRIMARY KEY (rarity_id);


--
-- Name: rarity rarity_rarity_id_game_id_key; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.rarity
    ADD CONSTRAINT rarity_rarity_id_game_id_key UNIQUE (rarity_id, game_id);


--
-- Name: set_ref set_ref_pkey; Type: CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.set_ref
    ADD CONSTRAINT set_ref_pkey PRIMARY KEY (source_id, external_id);


--
-- Name: source source_code_key; Type: CONSTRAINT; Schema: ingest; Owner: -
--

ALTER TABLE ONLY ingest.source
    ADD CONSTRAINT source_code_key UNIQUE (code);


--
-- Name: source source_pkey; Type: CONSTRAINT; Schema: ingest; Owner: -
--

ALTER TABLE ONLY ingest.source
    ADD CONSTRAINT source_pkey PRIMARY KEY (source_id);


--
-- Name: sync_run sync_run_pkey; Type: CONSTRAINT; Schema: ingest; Owner: -
--

ALTER TABLE ONLY ingest.sync_run
    ADD CONSTRAINT sync_run_pkey PRIMARY KEY (sync_run_id);


--
-- Name: card_condition card_condition_pkey; Type: CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.card_condition
    ADD CONSTRAINT card_condition_pkey PRIMARY KEY (condition_code);


--
-- Name: card_condition card_condition_sort_order_key; Type: CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.card_condition
    ADD CONSTRAINT card_condition_sort_order_key UNIQUE (sort_order);


--
-- Name: exchange_rate exchange_rate_pkey; Type: CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.exchange_rate
    ADD CONSTRAINT exchange_rate_pkey PRIMARY KEY (base, quote, rate_on);


--
-- Name: price_current price_current_variant_id_source_id_currency_lang_code_condi_key; Type: CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_current
    ADD CONSTRAINT price_current_variant_id_source_id_currency_lang_code_condi_key UNIQUE NULLS NOT DISTINCT (variant_id, source_id, currency, lang_code, condition_code);


--
-- Name: price_history price_history_variant_id_source_id_captured_on_currency_lan_key; Type: CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_history
    ADD CONSTRAINT price_history_variant_id_source_id_captured_on_currency_lan_key UNIQUE NULLS NOT DISTINCT (variant_id, source_id, captured_on, currency, lang_code, condition_code);


--
-- Name: product_ref product_ref_pkey; Type: CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.product_ref
    ADD CONSTRAINT product_ref_pkey PRIMARY KEY (source_id, external_id, variant_id);


--
-- Name: app_user app_user_calendar_token_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.app_user
    ADD CONSTRAINT app_user_calendar_token_key UNIQUE (calendar_token);


--
-- Name: app_user app_user_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.app_user
    ADD CONSTRAINT app_user_pkey PRIMARY KEY (user_id);


--
-- Name: binder_pocket binder_pocket_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.binder_pocket
    ADD CONSTRAINT binder_pocket_pkey PRIMARY KEY (collection_id, page, pocket);


--
-- Name: binder_pocket binder_pocket_version_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.binder_pocket
    ADD CONSTRAINT binder_pocket_version_key UNIQUE (collection_id, variant_id) DEFERRABLE;


--
-- Name: change change_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.change
    ADD CONSTRAINT change_pkey PRIMARY KEY (user_id, change_id);


--
-- Name: collection collection_collection_id_user_id_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection
    ADD CONSTRAINT collection_collection_id_user_id_key UNIQUE (collection_id, user_id);


--
-- Name: collection_item collection_item_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection_item
    ADD CONSTRAINT collection_item_pkey PRIMARY KEY (collection_id, holding_id);


--
-- Name: collection collection_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection
    ADD CONSTRAINT collection_pkey PRIMARY KEY (collection_id);


--
-- Name: collection collection_user_id_name_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection
    ADD CONSTRAINT collection_user_id_name_key UNIQUE (user_id, name);


--
-- Name: custom_set_card custom_set_card_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.custom_set_card
    ADD CONSTRAINT custom_set_card_pkey PRIMARY KEY (custom_set_id, printing_id);


--
-- Name: custom_set custom_set_custom_set_id_user_id_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.custom_set
    ADD CONSTRAINT custom_set_custom_set_id_user_id_key UNIQUE (custom_set_id, user_id);


--
-- Name: custom_set custom_set_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.custom_set
    ADD CONSTRAINT custom_set_pkey PRIMARY KEY (custom_set_id);


--
-- Name: custom_set custom_set_user_id_name_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.custom_set
    ADD CONSTRAINT custom_set_user_id_name_key UNIQUE (user_id, name);


--
-- Name: holding_photo holding_photo_file_name_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding_photo
    ADD CONSTRAINT holding_photo_file_name_key UNIQUE (file_name);


--
-- Name: holding_photo holding_photo_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding_photo
    ADD CONSTRAINT holding_photo_pkey PRIMARY KEY (photo_id);


--
-- Name: holding holding_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding
    ADD CONSTRAINT holding_pkey PRIMARY KEY (holding_id);


--
-- Name: holding holding_version_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding
    ADD CONSTRAINT holding_version_key UNIQUE NULLS NOT DISTINCT (user_id, variant_id, lang_code, condition_code, grading_company, grade);


--
-- Name: import_batch import_batch_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_batch
    ADD CONSTRAINT import_batch_pkey PRIMARY KEY (import_batch_id);


--
-- Name: import_draft import_draft_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_draft
    ADD CONSTRAINT import_draft_pkey PRIMARY KEY (import_draft_id);


--
-- Name: import_draft_row import_draft_row_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_draft_row
    ADD CONSTRAINT import_draft_row_pkey PRIMARY KEY (import_draft_id, line);


--
-- Name: import_draft import_draft_user_id_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_draft
    ADD CONSTRAINT import_draft_user_id_key UNIQUE (user_id);


--
-- Name: movement movement_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.movement
    ADD CONSTRAINT movement_pkey PRIMARY KEY (movement_id);


--
-- Name: place place_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.place
    ADD CONSTRAINT place_pkey PRIMARY KEY (place_id);


--
-- Name: place place_place_id_user_id_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.place
    ADD CONSTRAINT place_place_id_user_id_key UNIQUE (place_id, user_id);


--
-- Name: place place_user_id_name_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.place
    ADD CONSTRAINT place_user_id_name_key UNIQUE (user_id, name);


--
-- Name: price_alert price_alert_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.price_alert
    ADD CONSTRAINT price_alert_pkey PRIMARY KEY (price_alert_id);


--
-- Name: price_alert price_alert_user_id_variant_id_direction_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.price_alert
    ADD CONSTRAINT price_alert_user_id_variant_id_direction_key UNIQUE (user_id, variant_id, direction);


--
-- Name: saved_filter saved_filter_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.saved_filter
    ADD CONSTRAINT saved_filter_pkey PRIMARY KEY (saved_filter_id);


--
-- Name: saved_filter saved_filter_user_id_name_key; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.saved_filter
    ADD CONSTRAINT saved_filter_user_id_name_key UNIQUE (user_id, name);


--
-- Name: set_notification set_notification_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.set_notification
    ADD CONSTRAINT set_notification_pkey PRIMARY KEY (user_id, set_id, kind);


--
-- Name: set_reminder set_reminder_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.set_reminder
    ADD CONSTRAINT set_reminder_pkey PRIMARY KEY (user_id, set_id);


--
-- Name: trade_exclusion trade_exclusion_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.trade_exclusion
    ADD CONSTRAINT trade_exclusion_pkey PRIMARY KEY (user_id, variant_id);


--
-- Name: value_daily value_daily_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.value_daily
    ADD CONSTRAINT value_daily_pkey PRIMARY KEY (user_id, game_id, day);


--
-- Name: wishlist_item wishlist_item_pkey; Type: CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.wishlist_item
    ADD CONSTRAINT wishlist_item_pkey PRIMARY KEY (wishlist_item_id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: session_user_id_idx; Type: INDEX; Schema: auth; Owner: -
--

CREATE INDEX session_user_id_idx ON auth.session USING btree (user_id);


--
-- Name: card_attributes_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX card_attributes_idx ON catalog.card USING gin (attributes jsonb_path_ops);


--
-- Name: card_i18n_name_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX card_i18n_name_idx ON catalog.card_i18n USING gin (name public.gin_trgm_ops);


--
-- Name: card_name_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX card_name_idx ON catalog.card USING gin (name public.gin_trgm_ops);


--
-- Name: card_ref_card_id_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX card_ref_card_id_idx ON catalog.card_ref USING btree (card_id);


--
-- Name: card_set_game_id_code_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX card_set_game_id_code_idx ON catalog.card_set USING btree (game_id, code);


--
-- Name: card_set_game_id_released_on_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX card_set_game_id_released_on_idx ON catalog.card_set USING btree (game_id, released_on DESC);


--
-- Name: printing_card_id_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX printing_card_id_idx ON catalog.printing USING btree (card_id);


--
-- Name: printing_i18n_prefix_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX printing_i18n_prefix_idx ON catalog.printing_i18n USING btree (lower(split_part(printed_code, '-'::text, 1)));


--
-- Name: printing_i18n_printed_code_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX printing_i18n_printed_code_idx ON catalog.printing_i18n USING btree (printed_code);


--
-- Name: printing_place_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX printing_place_idx ON catalog.printing USING btree (set_id, collector_number, card_id) WHERE (retired_on IS NULL);


--
-- Name: printing_ref_printing_id_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX printing_ref_printing_id_idx ON catalog.printing_ref USING btree (printing_id);


--
-- Name: printing_search_words_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX printing_search_words_idx ON catalog.printing_search USING gin (words public.gin_trgm_ops, details public.gin_trgm_ops);


--
-- Name: set_ref_set_id_idx; Type: INDEX; Schema: catalog; Owner: -
--

CREATE INDEX set_ref_set_id_idx ON catalog.set_ref USING btree (set_id);


--
-- Name: sync_run_source_id_job_started_at_idx; Type: INDEX; Schema: ingest; Owner: -
--

CREATE INDEX sync_run_source_id_job_started_at_idx ON ingest.sync_run USING btree (source_id, job, started_at DESC);


--
-- Name: product_ref_variant_id_idx; Type: INDEX; Schema: market; Owner: -
--

CREATE INDEX product_ref_variant_id_idx ON market.product_ref USING btree (variant_id);


--
-- Name: app_user_admin_key; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE UNIQUE INDEX app_user_admin_key ON portfolio.app_user USING btree (is_admin) WHERE is_admin;


--
-- Name: app_user_username_key; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE UNIQUE INDEX app_user_username_key ON portfolio.app_user USING btree (lower(username));


--
-- Name: binder_pocket_variant_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX binder_pocket_variant_id_idx ON portfolio.binder_pocket USING btree (variant_id);


--
-- Name: change_made_at_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX change_made_at_idx ON portfolio.change USING btree (made_at);


--
-- Name: collection_custom_set_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX collection_custom_set_id_idx ON portfolio.collection USING btree (custom_set_id);


--
-- Name: collection_followed_set_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX collection_followed_set_id_idx ON portfolio.collection USING btree (followed_set_id);


--
-- Name: collection_item_holding_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX collection_item_holding_id_idx ON portfolio.collection_item USING btree (holding_id);


--
-- Name: collection_place_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX collection_place_id_idx ON portfolio.collection USING btree (place_id);


--
-- Name: custom_set_card_printing_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX custom_set_card_printing_id_idx ON portfolio.custom_set_card USING btree (printing_id);


--
-- Name: holding_photo_holding_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX holding_photo_holding_id_idx ON portfolio.holding_photo USING btree (holding_id);


--
-- Name: holding_place_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX holding_place_id_idx ON portfolio.holding USING btree (place_id);


--
-- Name: holding_variant_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX holding_variant_id_idx ON portfolio.holding USING btree (variant_id);


--
-- Name: import_batch_user_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX import_batch_user_id_idx ON portfolio.import_batch USING btree (user_id);


--
-- Name: import_draft_updated_at_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX import_draft_updated_at_idx ON portfolio.import_draft USING btree (updated_at);


--
-- Name: movement_holding_id_occurred_on_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX movement_holding_id_occurred_on_idx ON portfolio.movement USING btree (holding_id, occurred_on);


--
-- Name: movement_import_batch_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX movement_import_batch_id_idx ON portfolio.movement USING btree (import_batch_id) WHERE (import_batch_id IS NOT NULL);


--
-- Name: movement_occurred_on_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX movement_occurred_on_idx ON portfolio.movement USING btree (occurred_on);


--
-- Name: price_alert_variant_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX price_alert_variant_id_idx ON portfolio.price_alert USING btree (variant_id);


--
-- Name: trade_exclusion_variant_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX trade_exclusion_variant_id_idx ON portfolio.trade_exclusion USING btree (variant_id);


--
-- Name: wishlist_item_collection_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX wishlist_item_collection_id_idx ON portfolio.wishlist_item USING btree (collection_id);


--
-- Name: wishlist_item_printing_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX wishlist_item_printing_id_idx ON portfolio.wishlist_item USING btree (printing_id);


--
-- Name: wishlist_item_user_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX wishlist_item_user_id_idx ON portfolio.wishlist_item USING btree (user_id);


--
-- Name: wishlist_item_variant_id_idx; Type: INDEX; Schema: portfolio; Owner: -
--

CREATE INDEX wishlist_item_variant_id_idx ON portfolio.wishlist_item USING btree (variant_id);


--
-- Name: binder_pocket binder_pocket_check; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER binder_pocket_check BEFORE INSERT OR UPDATE OF collection_id, variant_id ON portfolio.binder_pocket FOR EACH ROW EXECUTE FUNCTION portfolio.check_pocket();


--
-- Name: collection collection_change; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER collection_change BEFORE UPDATE OF user_id, game_id, followed_set_id, custom_set_id ON portfolio.collection FOR EACH ROW EXECUTE FUNCTION portfolio.check_collection_change();


--
-- Name: collection_item collection_item_apply; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER collection_item_apply AFTER INSERT OR DELETE OR UPDATE ON portfolio.collection_item FOR EACH ROW EXECUTE FUNCTION portfolio.apply_allocation();


--
-- Name: collection_item collection_item_check; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER collection_item_check BEFORE INSERT OR UPDATE ON portfolio.collection_item FOR EACH ROW EXECUTE FUNCTION portfolio.check_collection_item();


--
-- Name: collection_item collection_item_gone; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER collection_item_gone AFTER DELETE ON portfolio.collection_item REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION portfolio.empty_pockets();


--
-- Name: collection_item collection_item_moved; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER collection_item_moved AFTER UPDATE OF collection_id, holding_id ON portfolio.collection_item FOR EACH ROW EXECUTE FUNCTION portfolio.after_item_moved();


--
-- Name: custom_set_card custom_set_card_changed; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER custom_set_card_changed AFTER UPDATE ON portfolio.custom_set_card REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION portfolio.check_custom_set_change();


--
-- Name: custom_set_card custom_set_card_gone; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER custom_set_card_gone AFTER DELETE ON portfolio.custom_set_card REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION portfolio.check_custom_set_change();


--
-- Name: holding holding_change; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER holding_change AFTER UPDATE OF variant_id, lang_code, condition_code ON portfolio.holding FOR EACH ROW WHEN ((((old.variant_id IS DISTINCT FROM new.variant_id) OR (old.lang_code IS DISTINCT FROM new.lang_code)) OR (old.condition_code IS DISTINCT FROM new.condition_code))) EXECUTE FUNCTION portfolio.after_holding_change();


--
-- Name: holding holding_delete; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER holding_delete BEFORE DELETE ON portfolio.holding FOR EACH ROW EXECUTE FUNCTION portfolio.before_holding_delete();


--
-- Name: movement movement_apply; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER movement_apply AFTER INSERT OR DELETE OR UPDATE ON portfolio.movement FOR EACH ROW EXECUTE FUNCTION portfolio.apply_movement();


--
-- Name: app_user open_account_delete; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER open_account_delete BEFORE DELETE ON portfolio.app_user FOR EACH ROW WHEN ((old.deleted_at IS NULL)) EXECUTE FUNCTION portfolio.refuse_open_account_delete();


--
-- Name: app_user registration_check; Type: TRIGGER; Schema: portfolio; Owner: -
--

CREATE TRIGGER registration_check BEFORE INSERT ON portfolio.app_user FOR EACH ROW EXECUTE FUNCTION auth.check_registration();


--
-- Name: credential credential_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.credential
    ADD CONSTRAINT credential_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: session session_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.session
    ADD CONSTRAINT session_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: card card_game_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card
    ADD CONSTRAINT card_game_id_fkey FOREIGN KEY (game_id) REFERENCES catalog.game(game_id);


--
-- Name: card_i18n card_i18n_card_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_i18n
    ADD CONSTRAINT card_i18n_card_id_fkey FOREIGN KEY (card_id) REFERENCES catalog.card(card_id) ON DELETE CASCADE;


--
-- Name: card_i18n card_i18n_lang_code_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_i18n
    ADD CONSTRAINT card_i18n_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: card_ref card_ref_card_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_ref
    ADD CONSTRAINT card_ref_card_id_fkey FOREIGN KEY (card_id) REFERENCES catalog.card(card_id) ON DELETE CASCADE;


--
-- Name: card_ref card_ref_source_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_ref
    ADD CONSTRAINT card_ref_source_id_fkey FOREIGN KEY (source_id) REFERENCES ingest.source(source_id);


--
-- Name: card_set card_set_game_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_set
    ADD CONSTRAINT card_set_game_id_fkey FOREIGN KEY (game_id) REFERENCES catalog.game(game_id);


--
-- Name: card_set_i18n card_set_i18n_lang_code_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_set_i18n
    ADD CONSTRAINT card_set_i18n_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: card_set_i18n card_set_i18n_set_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_set_i18n
    ADD CONSTRAINT card_set_i18n_set_id_fkey FOREIGN KEY (set_id) REFERENCES catalog.card_set(set_id) ON DELETE CASCADE;


--
-- Name: card_set card_set_parent_set_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.card_set
    ADD CONSTRAINT card_set_parent_set_id_fkey FOREIGN KEY (parent_set_id) REFERENCES catalog.card_set(set_id);


--
-- Name: printing printing_card_id_game_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing
    ADD CONSTRAINT printing_card_id_game_id_fkey FOREIGN KEY (card_id, game_id) REFERENCES catalog.card(card_id, game_id);


--
-- Name: printing_i18n printing_i18n_lang_code_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_i18n
    ADD CONSTRAINT printing_i18n_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: printing_i18n printing_i18n_printing_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_i18n
    ADD CONSTRAINT printing_i18n_printing_id_fkey FOREIGN KEY (printing_id) REFERENCES catalog.printing(printing_id) ON DELETE CASCADE;


--
-- Name: printing printing_rarity_id_game_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing
    ADD CONSTRAINT printing_rarity_id_game_id_fkey FOREIGN KEY (rarity_id, game_id) REFERENCES catalog.rarity(rarity_id, game_id);


--
-- Name: printing_ref printing_ref_lang_code_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_ref
    ADD CONSTRAINT printing_ref_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: printing_ref printing_ref_printing_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_ref
    ADD CONSTRAINT printing_ref_printing_id_fkey FOREIGN KEY (printing_id) REFERENCES catalog.printing(printing_id) ON DELETE CASCADE;


--
-- Name: printing_ref printing_ref_source_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_ref
    ADD CONSTRAINT printing_ref_source_id_fkey FOREIGN KEY (source_id) REFERENCES ingest.source(source_id);


--
-- Name: printing_search printing_search_printing_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_search
    ADD CONSTRAINT printing_search_printing_id_fkey FOREIGN KEY (printing_id) REFERENCES catalog.printing(printing_id) ON DELETE CASCADE;


--
-- Name: printing printing_set_id_game_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing
    ADD CONSTRAINT printing_set_id_game_id_fkey FOREIGN KEY (set_id, game_id) REFERENCES catalog.card_set(set_id, game_id);


--
-- Name: printing_variant printing_variant_finish_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_variant
    ADD CONSTRAINT printing_variant_finish_fkey FOREIGN KEY (finish) REFERENCES catalog.finish(code);


--
-- Name: printing_variant printing_variant_printing_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.printing_variant
    ADD CONSTRAINT printing_variant_printing_id_fkey FOREIGN KEY (printing_id) REFERENCES catalog.printing(printing_id) ON DELETE CASCADE;


--
-- Name: rarity rarity_game_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.rarity
    ADD CONSTRAINT rarity_game_id_fkey FOREIGN KEY (game_id) REFERENCES catalog.game(game_id);


--
-- Name: set_ref set_ref_set_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.set_ref
    ADD CONSTRAINT set_ref_set_id_fkey FOREIGN KEY (set_id) REFERENCES catalog.card_set(set_id) ON DELETE CASCADE;


--
-- Name: set_ref set_ref_source_id_fkey; Type: FK CONSTRAINT; Schema: catalog; Owner: -
--

ALTER TABLE ONLY catalog.set_ref
    ADD CONSTRAINT set_ref_source_id_fkey FOREIGN KEY (source_id) REFERENCES ingest.source(source_id);


--
-- Name: sync_run sync_run_source_id_fkey; Type: FK CONSTRAINT; Schema: ingest; Owner: -
--

ALTER TABLE ONLY ingest.sync_run
    ADD CONSTRAINT sync_run_source_id_fkey FOREIGN KEY (source_id) REFERENCES ingest.source(source_id);


--
-- Name: price_current price_current_condition_code_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_current
    ADD CONSTRAINT price_current_condition_code_fkey FOREIGN KEY (condition_code) REFERENCES market.card_condition(condition_code);


--
-- Name: price_current price_current_lang_code_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_current
    ADD CONSTRAINT price_current_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: price_current price_current_source_id_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_current
    ADD CONSTRAINT price_current_source_id_fkey FOREIGN KEY (source_id) REFERENCES ingest.source(source_id);


--
-- Name: price_current price_current_variant_id_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_current
    ADD CONSTRAINT price_current_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES catalog.printing_variant(variant_id) ON DELETE CASCADE;


--
-- Name: price_history price_history_condition_code_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_history
    ADD CONSTRAINT price_history_condition_code_fkey FOREIGN KEY (condition_code) REFERENCES market.card_condition(condition_code);


--
-- Name: price_history price_history_lang_code_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_history
    ADD CONSTRAINT price_history_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: price_history price_history_source_id_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_history
    ADD CONSTRAINT price_history_source_id_fkey FOREIGN KEY (source_id) REFERENCES ingest.source(source_id);


--
-- Name: price_history price_history_variant_id_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.price_history
    ADD CONSTRAINT price_history_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES catalog.printing_variant(variant_id) ON DELETE CASCADE;


--
-- Name: product_ref product_ref_source_id_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.product_ref
    ADD CONSTRAINT product_ref_source_id_fkey FOREIGN KEY (source_id) REFERENCES ingest.source(source_id);


--
-- Name: product_ref product_ref_variant_id_fkey; Type: FK CONSTRAINT; Schema: market; Owner: -
--

ALTER TABLE ONLY market.product_ref
    ADD CONSTRAINT product_ref_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES catalog.printing_variant(variant_id) ON DELETE CASCADE;


--
-- Name: app_user app_user_default_card_lang_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.app_user
    ADD CONSTRAINT app_user_default_card_lang_fkey FOREIGN KEY (default_card_lang) REFERENCES catalog.language(lang_code);


--
-- Name: app_user app_user_default_condition_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.app_user
    ADD CONSTRAINT app_user_default_condition_fkey FOREIGN KEY (default_condition) REFERENCES market.card_condition(condition_code);


--
-- Name: app_user app_user_price_source_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.app_user
    ADD CONSTRAINT app_user_price_source_id_fkey FOREIGN KEY (price_source_id) REFERENCES ingest.source(source_id);


--
-- Name: app_user app_user_ui_lang_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.app_user
    ADD CONSTRAINT app_user_ui_lang_fkey FOREIGN KEY (ui_lang) REFERENCES catalog.language(lang_code);


--
-- Name: binder_pocket binder_pocket_collection_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.binder_pocket
    ADD CONSTRAINT binder_pocket_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES portfolio.collection(collection_id) ON DELETE CASCADE;


--
-- Name: binder_pocket binder_pocket_variant_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.binder_pocket
    ADD CONSTRAINT binder_pocket_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES catalog.printing_variant(variant_id) ON DELETE RESTRICT;


--
-- Name: change change_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.change
    ADD CONSTRAINT change_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: collection collection_custom_set_fk; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection
    ADD CONSTRAINT collection_custom_set_fk FOREIGN KEY (custom_set_id, user_id) REFERENCES portfolio.custom_set(custom_set_id, user_id) ON DELETE SET NULL (custom_set_id);


--
-- Name: collection collection_followed_set_game_fk; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection
    ADD CONSTRAINT collection_followed_set_game_fk FOREIGN KEY (followed_set_id, game_id) REFERENCES catalog.card_set(set_id, game_id) ON DELETE SET NULL (followed_set_id);


--
-- Name: collection collection_game_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection
    ADD CONSTRAINT collection_game_id_fkey FOREIGN KEY (game_id) REFERENCES catalog.game(game_id);


--
-- Name: collection_item collection_item_collection_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection_item
    ADD CONSTRAINT collection_item_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES portfolio.collection(collection_id) ON DELETE CASCADE;


--
-- Name: collection_item collection_item_holding_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection_item
    ADD CONSTRAINT collection_item_holding_id_fkey FOREIGN KEY (holding_id) REFERENCES portfolio.holding(holding_id) ON DELETE CASCADE;


--
-- Name: collection collection_place_id_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection
    ADD CONSTRAINT collection_place_id_user_id_fkey FOREIGN KEY (place_id, user_id) REFERENCES portfolio.place(place_id, user_id) ON DELETE SET NULL (place_id);


--
-- Name: collection collection_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.collection
    ADD CONSTRAINT collection_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: custom_set_card custom_set_card_custom_set_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.custom_set_card
    ADD CONSTRAINT custom_set_card_custom_set_id_fkey FOREIGN KEY (custom_set_id) REFERENCES portfolio.custom_set(custom_set_id) ON DELETE CASCADE;


--
-- Name: custom_set_card custom_set_card_printing_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.custom_set_card
    ADD CONSTRAINT custom_set_card_printing_id_fkey FOREIGN KEY (printing_id) REFERENCES catalog.printing(printing_id) ON DELETE RESTRICT;


--
-- Name: custom_set custom_set_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.custom_set
    ADD CONSTRAINT custom_set_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: holding holding_condition_code_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding
    ADD CONSTRAINT holding_condition_code_fkey FOREIGN KEY (condition_code) REFERENCES market.card_condition(condition_code);


--
-- Name: holding holding_lang_code_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding
    ADD CONSTRAINT holding_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: holding_photo holding_photo_holding_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding_photo
    ADD CONSTRAINT holding_photo_holding_id_fkey FOREIGN KEY (holding_id) REFERENCES portfolio.holding(holding_id) ON DELETE CASCADE;


--
-- Name: holding holding_place_id_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding
    ADD CONSTRAINT holding_place_id_user_id_fkey FOREIGN KEY (place_id, user_id) REFERENCES portfolio.place(place_id, user_id) ON DELETE SET NULL (place_id);


--
-- Name: holding holding_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding
    ADD CONSTRAINT holding_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: holding holding_variant_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.holding
    ADD CONSTRAINT holding_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES catalog.printing_variant(variant_id) ON DELETE RESTRICT;


--
-- Name: import_batch import_batch_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_batch
    ADD CONSTRAINT import_batch_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: import_draft_row import_draft_row_condition_code_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_draft_row
    ADD CONSTRAINT import_draft_row_condition_code_fkey FOREIGN KEY (condition_code) REFERENCES market.card_condition(condition_code);


--
-- Name: import_draft_row import_draft_row_import_draft_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_draft_row
    ADD CONSTRAINT import_draft_row_import_draft_id_fkey FOREIGN KEY (import_draft_id) REFERENCES portfolio.import_draft(import_draft_id) ON DELETE CASCADE;


--
-- Name: import_draft_row import_draft_row_lang_code_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_draft_row
    ADD CONSTRAINT import_draft_row_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: import_draft import_draft_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.import_draft
    ADD CONSTRAINT import_draft_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: movement movement_holding_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.movement
    ADD CONSTRAINT movement_holding_id_fkey FOREIGN KEY (holding_id) REFERENCES portfolio.holding(holding_id) ON DELETE CASCADE;


--
-- Name: movement movement_import_batch_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.movement
    ADD CONSTRAINT movement_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES portfolio.import_batch(import_batch_id) ON DELETE CASCADE;


--
-- Name: place place_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.place
    ADD CONSTRAINT place_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: price_alert price_alert_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.price_alert
    ADD CONSTRAINT price_alert_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: price_alert price_alert_variant_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.price_alert
    ADD CONSTRAINT price_alert_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES catalog.printing_variant(variant_id) ON DELETE RESTRICT;


--
-- Name: saved_filter saved_filter_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.saved_filter
    ADD CONSTRAINT saved_filter_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: set_notification set_notification_set_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.set_notification
    ADD CONSTRAINT set_notification_set_id_fkey FOREIGN KEY (set_id) REFERENCES catalog.card_set(set_id) ON DELETE CASCADE;


--
-- Name: set_notification set_notification_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.set_notification
    ADD CONSTRAINT set_notification_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: set_reminder set_reminder_set_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.set_reminder
    ADD CONSTRAINT set_reminder_set_id_fkey FOREIGN KEY (set_id) REFERENCES catalog.card_set(set_id) ON DELETE CASCADE;


--
-- Name: set_reminder set_reminder_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.set_reminder
    ADD CONSTRAINT set_reminder_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: trade_exclusion trade_exclusion_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.trade_exclusion
    ADD CONSTRAINT trade_exclusion_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: trade_exclusion trade_exclusion_variant_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.trade_exclusion
    ADD CONSTRAINT trade_exclusion_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES catalog.printing_variant(variant_id) ON DELETE RESTRICT;


--
-- Name: value_daily value_daily_game_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.value_daily
    ADD CONSTRAINT value_daily_game_id_fkey FOREIGN KEY (game_id) REFERENCES catalog.game(game_id);


--
-- Name: value_daily value_daily_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.value_daily
    ADD CONSTRAINT value_daily_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: wishlist_item wishlist_item_collection_id_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.wishlist_item
    ADD CONSTRAINT wishlist_item_collection_id_user_id_fkey FOREIGN KEY (collection_id, user_id) REFERENCES portfolio.collection(collection_id, user_id) ON DELETE SET NULL (collection_id);


--
-- Name: wishlist_item wishlist_item_condition_code_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.wishlist_item
    ADD CONSTRAINT wishlist_item_condition_code_fkey FOREIGN KEY (condition_code) REFERENCES market.card_condition(condition_code);


--
-- Name: wishlist_item wishlist_item_lang_code_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.wishlist_item
    ADD CONSTRAINT wishlist_item_lang_code_fkey FOREIGN KEY (lang_code) REFERENCES catalog.language(lang_code);


--
-- Name: wishlist_item wishlist_item_printing_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.wishlist_item
    ADD CONSTRAINT wishlist_item_printing_id_fkey FOREIGN KEY (printing_id) REFERENCES catalog.printing(printing_id) ON DELETE RESTRICT;


--
-- Name: wishlist_item wishlist_item_user_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.wishlist_item
    ADD CONSTRAINT wishlist_item_user_id_fkey FOREIGN KEY (user_id) REFERENCES portfolio.app_user(user_id) ON DELETE CASCADE;


--
-- Name: wishlist_item wishlist_item_variant_id_printing_id_fkey; Type: FK CONSTRAINT; Schema: portfolio; Owner: -
--

ALTER TABLE ONLY portfolio.wishlist_item
    ADD CONSTRAINT wishlist_item_variant_id_printing_id_fkey FOREIGN KEY (variant_id, printing_id) REFERENCES catalog.printing_variant(variant_id, printing_id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

\unrestrict dbmate


--
-- Dbmate schema migrations
--

INSERT INTO public.schema_migrations (version) VALUES
    ('20261223090000'),
    ('20261223090100'),
    ('20261225090000'),
    ('20261225090100'),
    ('20261225090200'),
    ('20261225090300'),
    ('20261225090400'),
    ('20261225090500'),
    ('20261225090600');
