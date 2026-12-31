-- migrate:up
CREATE FUNCTION catalog.plain(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE -- like `plain` of the app
RETURN regexp_replace(regexp_replace(normalize(lower(t COLLATE pg_c_utf8), NFD), '[\u0300-\u036f''’.:]', '', 'g'), '([a-z])/(?=[a-z])', '\1', 'g');
CREATE FUNCTION catalog.sort_key(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE -- "Card 2" before "Card 10"
RETURN regexp_replace(regexp_replace(catalog.plain(t), '(\d+)', '0000000\1', 'g'), '\d*(\d{8})', '\1', 'g');
CREATE TABLE catalog.printing_search ( -- what the search reads, one line for each printing, written only by refresh_search
  printing_id  bigint PRIMARY KEY REFERENCES catalog.printing ON DELETE CASCADE,
  game_id      smallint NOT NULL, is_retired boolean NOT NULL,
  words        text NOT NULL,             -- names and codes
  details      text NOT NULL,             -- expansion, rarity, artist
  order_en     text COLLATE "C" NOT NULL, -- name in English, ready to sort
  order_it     text COLLATE "C" NOT NULL, -- name in Italian, or in English when there is none
  order_number text COLLATE "C" NOT NULL
);
CREATE INDEX printing_search_words_idx ON catalog.printing_search USING gin (words gin_trgm_ops, details gin_trgm_ops);
CREATE INDEX printing_i18n_prefix_idx ON catalog.printing_i18n (lower(split_part(printed_code, '-', 1)));
CREATE FUNCTION catalog.refresh_search() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER -- it says how many lines have changed
SET search_path = pg_catalog SET enable_nestloop = off SET work_mem = '64MB' AS $$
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
REVOKE EXECUTE ON FUNCTION catalog.refresh_search() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION catalog.refresh_search() TO cardcollector_jobs; -- the roles are of WU-20, step 3
SELECT catalog.refresh_search();

-- migrate:down
DROP FUNCTION catalog.refresh_search();
DROP INDEX catalog.printing_i18n_prefix_idx;
DROP TABLE catalog.printing_search;
DROP FUNCTION catalog.sort_key(text), catalog.plain(text);
