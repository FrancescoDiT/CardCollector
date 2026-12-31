-- migrate:up
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE SCHEMA IF NOT EXISTS market;
CREATE SCHEMA IF NOT EXISTS portfolio;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS ingest;
CREATE COLLATION catalog.by_number (provider = icu, locale = 'und-u-kn'); -- sorts the numbers inside a text: 2, 10, 12a, 13

-- ---------- ingest: sources and sync runs ----------
CREATE TABLE ingest.source (
  source_id   smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        text NOT NULL UNIQUE,
  name        text NOT NULL,
  base_url    text,
  terms_url   text,
  is_active   boolean NOT NULL DEFAULT true
);
CREATE TABLE ingest.sync_run (
  sync_run_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id   smallint REFERENCES ingest.source, -- empty for the work that reads no source
  job         text NOT NULL CHECK (job IN ('sets','cards','prices','rates','migrations',
                                           'value','alerts','notices','cleanup','backup','restore_test')),
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status      text NOT NULL DEFAULT 'running' CHECK (status IN ('running','ok','partial','failed')),
  source_version text,
  stats       jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(stats) = 'object'),
  error       text,
  CONSTRAINT sync_run_source_ck CHECK ((source_id IS NULL) = (job IN ('value','alerts','notices','cleanup','backup','restore_test'))),
  CHECK (finished_at IS NULL OR finished_at >= started_at)
);
CREATE INDEX ON ingest.sync_run (source_id, job, started_at DESC);

-- ---------- catalog: lookups ----------
CREATE TABLE catalog.game (
  game_id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code    text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9_]+$'),
  name    text NOT NULL
);
CREATE TABLE catalog.language (
  lang_code   text PRIMARY KEY CHECK (lang_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  name_native text NOT NULL,
  is_ui       boolean NOT NULL DEFAULT false
);
CREATE TABLE catalog.finish (
  code text PRIMARY KEY CHECK (code ~ '^[a-z0-9_]+$'),
  name text NOT NULL
);
CREATE TABLE catalog.rarity (
  rarity_id  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  game_id    smallint NOT NULL REFERENCES catalog.game,
  code       text NOT NULL,
  name       text NOT NULL,
  sort_order smallint,
  UNIQUE (game_id, code),
  UNIQUE (rarity_id, game_id)
);

-- ---------- catalog: sets (expansions) ----------
CREATE TABLE catalog.card_set (
  set_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  game_id       smallint NOT NULL REFERENCES catalog.game,
  region        text NOT NULL DEFAULT 'intl' CHECK (region IN ('intl','asia')),
  slug          text NOT NULL,
  code          text,
  name          text NOT NULL,
  set_type      text,
  series_name   text,
  parent_set_id bigint REFERENCES catalog.card_set,
  released_on   date,
  card_count          integer CHECK (card_count >= 0),
  card_count_official integer CHECK (card_count_official >= 0),
  is_digital    boolean NOT NULL DEFAULT false,
  icon_url      text,
  logo_url      text,
  attributes    jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attributes) = 'object'),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, region, slug),
  UNIQUE (set_id, game_id)
);
CREATE INDEX ON catalog.card_set (game_id, released_on DESC);
CREATE INDEX ON catalog.card_set (game_id, code);
CREATE TABLE catalog.card_set_i18n (
  set_id      bigint NOT NULL REFERENCES catalog.card_set ON DELETE CASCADE,
  lang_code   text NOT NULL REFERENCES catalog.language,
  name        text NOT NULL,
  local_code  text,
  released_on date,
  logo_url    text,
  PRIMARY KEY (set_id, lang_code)
);

-- ---------- catalog: logical card ----------
CREATE TABLE catalog.card (
  card_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  game_id    smallint NOT NULL REFERENCES catalog.game,
  name       text NOT NULL,
  type_line  text,
  attributes jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attributes) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (card_id, game_id)
);
CREATE INDEX ON catalog.card USING gin (name gin_trgm_ops);
CREATE INDEX ON catalog.card USING gin (attributes jsonb_path_ops);
CREATE TABLE catalog.card_i18n (
  card_id    bigint NOT NULL REFERENCES catalog.card ON DELETE CASCADE,
  lang_code  text NOT NULL REFERENCES catalog.language,
  name       text NOT NULL,
  type_line  text,
  rules_text text,
  attributes jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attributes) = 'object'),
  PRIMARY KEY (card_id, lang_code)
);
CREATE INDEX ON catalog.card_i18n USING gin (name gin_trgm_ops);

-- ---------- catalog: printing, printing language, variant ----------
CREATE TABLE catalog.printing (
  printing_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  game_id          smallint NOT NULL,
  card_id          bigint NOT NULL,
  set_id           bigint NOT NULL,
  rarity_id        integer,
  collector_number text NOT NULL,
  art_key          text NOT NULL DEFAULT '',
  artist           text,
  released_on      date,
  retired_on       date,
  attributes       jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attributes) = 'object'),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (card_id, game_id)   REFERENCES catalog.card (card_id, game_id),
  FOREIGN KEY (set_id, game_id)    REFERENCES catalog.card_set (set_id, game_id),
  FOREIGN KEY (rarity_id, game_id) REFERENCES catalog.rarity (rarity_id, game_id),
  UNIQUE NULLS NOT DISTINCT (set_id, card_id, collector_number, rarity_id, art_key),
  UNIQUE (printing_id, game_id)
);
CREATE INDEX ON catalog.printing (card_id);
CREATE TABLE catalog.printing_i18n (
  printing_id  bigint NOT NULL REFERENCES catalog.printing ON DELETE CASCADE,
  lang_code    text NOT NULL REFERENCES catalog.language,
  printed_code text,
  printed_name text,
  image_small_url text,
  image_large_url text,
  PRIMARY KEY (printing_id, lang_code)
);
CREATE INDEX ON catalog.printing_i18n (printed_code);
CREATE TABLE catalog.printing_variant (
  variant_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  printing_id  bigint NOT NULL REFERENCES catalog.printing ON DELETE CASCADE,
  finish       text NOT NULL DEFAULT 'normal' REFERENCES catalog.finish,
  edition      text NOT NULL DEFAULT 'none' CHECK (edition IN ('none','unlimited','first','limited')),
  detail       text NOT NULL DEFAULT '',
  size         text NOT NULL DEFAULT 'standard' CHECK (size IN ('standard','jumbo')),
  attributes   jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attributes) = 'object'),
  is_manual    boolean NOT NULL DEFAULT false,
  UNIQUE (printing_id, finish, edition, detail, size),
  UNIQUE (variant_id, printing_id)
);

-- ---------- catalog: external identifiers ----------
CREATE TABLE catalog.set_ref (
  source_id smallint NOT NULL REFERENCES ingest.source,
  external_id text NOT NULL,
  set_id bigint NOT NULL REFERENCES catalog.card_set ON DELETE CASCADE,
  PRIMARY KEY (source_id, external_id)
);
CREATE INDEX ON catalog.set_ref (set_id);
CREATE TABLE catalog.card_ref (
  source_id smallint NOT NULL REFERENCES ingest.source,
  external_id text NOT NULL,
  card_id bigint NOT NULL REFERENCES catalog.card ON DELETE CASCADE,
  PRIMARY KEY (source_id, external_id)
);
CREATE INDEX ON catalog.card_ref (card_id);
CREATE TABLE catalog.printing_ref (
  source_id smallint NOT NULL REFERENCES ingest.source,
  external_id text NOT NULL,
  printing_id bigint NOT NULL REFERENCES catalog.printing ON DELETE CASCADE,
  lang_code text REFERENCES catalog.language,
  PRIMARY KEY (source_id, external_id)
);
CREATE INDEX ON catalog.printing_ref (printing_id);
CREATE TABLE market.product_ref (
  source_id smallint NOT NULL REFERENCES ingest.source,
  external_id text NOT NULL,
  variant_id bigint NOT NULL REFERENCES catalog.printing_variant ON DELETE CASCADE,
  PRIMARY KEY (source_id, external_id, variant_id)
);
CREATE INDEX ON market.product_ref (variant_id);

-- ---------- market: prices and exchange rates ----------
CREATE TABLE market.card_condition (
  condition_code text PRIMARY KEY,
  name text NOT NULL,
  sort_order smallint NOT NULL UNIQUE
);
CREATE TABLE market.price_current (
  variant_id      bigint NOT NULL REFERENCES catalog.printing_variant ON DELETE CASCADE,
  source_id       smallint NOT NULL REFERENCES ingest.source,
  currency        char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  lang_code       text REFERENCES catalog.language,
  condition_code  text REFERENCES market.card_condition,
  metric          text NOT NULL,
  reference_price numeric(12,2) NOT NULL CHECK (reference_price > 0),
  metrics         jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metrics) = 'object'),
  captured_on     date NOT NULL,
  UNIQUE NULLS NOT DISTINCT (variant_id, source_id, currency, lang_code, condition_code)
);
CREATE TABLE market.price_history (
  variant_id      bigint NOT NULL REFERENCES catalog.printing_variant ON DELETE CASCADE,
  source_id       smallint NOT NULL REFERENCES ingest.source,
  captured_on     date NOT NULL,
  currency        char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  lang_code       text REFERENCES catalog.language,
  condition_code  text REFERENCES market.card_condition,
  metric          text NOT NULL,
  reference_price numeric(12,2) NOT NULL CHECK (reference_price > 0),
  UNIQUE NULLS NOT DISTINCT (variant_id, source_id, captured_on, currency, lang_code, condition_code)
);
CREATE TABLE market.exchange_rate (
  rate_on date NOT NULL,
  base char(3) NOT NULL,
  quote char(3) NOT NULL,
  rate numeric(18,8) NOT NULL CHECK (rate > 0),
  PRIMARY KEY (base, quote, rate_on)
);

-- ---------- portfolio: users ----------
CREATE TABLE portfolio.app_user (
  user_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username      text NOT NULL CHECK (username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$'),
  ui_lang       text NOT NULL DEFAULT 'en' REFERENCES catalog.language,
  default_card_lang text NOT NULL DEFAULT 'it' REFERENCES catalog.language,
  default_condition text NOT NULL DEFAULT 'NM' REFERENCES market.card_condition,
  currency      char(3) NOT NULL DEFAULT 'EUR' CHECK (currency ~ '^[A-Z]{3}$'),
  price_source_id smallint REFERENCES ingest.source,
  keep_copies   smallint NOT NULL DEFAULT 1 CHECK (keep_copies >= 1),
  ui_settings   jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(ui_settings) = 'object'),
  calendar_token uuid UNIQUE,
  value_due_from date NOT NULL DEFAULT current_date, -- first day whose value must be computed
  value_running_from date,                           -- the same, for a refresh in progress
  is_admin      boolean NOT NULL DEFAULT false,      -- written by the database, see auth.check_registration
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,                         -- filled: the account is closed, its data stay
  CONSTRAINT admin_delete_ck CHECK (NOT is_admin OR deleted_at IS NULL),
  CONSTRAINT deleted_calendar_ck CHECK (deleted_at IS NULL OR calendar_token IS NULL)
);
CREATE UNIQUE INDEX app_user_username_key ON portfolio.app_user (lower(username));
CREATE UNIQUE INDEX app_user_admin_key ON portfolio.app_user (is_admin) WHERE is_admin; -- one administrator at most

-- ---------- auth: registration, passwords and sessions ----------
CREATE TABLE auth.registration (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  is_open  boolean NOT NULL DEFAULT true
);
CREATE TABLE auth.credential (
  user_id         bigint PRIMARY KEY REFERENCES portfolio.app_user ON DELETE CASCADE,
  password_hash   text NOT NULL CHECK (password_hash ~ '^\$argon2id\$v=19\$m=[0-9]+,t=[0-9]+,p=[0-9]+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$'),
  changed_at      timestamptz NOT NULL DEFAULT now(),
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  blocked_until   timestamptz
);
CREATE TABLE auth.session (
  token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  user_id    bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
CREATE INDEX ON auth.session (user_id);

-- ---------- portfolio: owned cards ----------
CREATE TABLE portfolio.place (
  place_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id  bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  name     text NOT NULL CHECK (btrim(name) <> ''),
  kind     text NOT NULL CHECK (kind IN ('box','binder','display')),
  UNIQUE (user_id, name),
  UNIQUE (place_id, user_id)
);
CREATE TABLE portfolio.holding (
  holding_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  variant_id     bigint NOT NULL REFERENCES catalog.printing_variant ON DELETE RESTRICT,
  lang_code      text NOT NULL REFERENCES catalog.language,
  condition_code text NOT NULL REFERENCES market.card_condition,
  grading_company text,
  grade          numeric(3,1),
  quantity       integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  allocated      integer NOT NULL DEFAULT 0,
  place_id       bigint,
  place_note     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT holding_allocation_ck CHECK (allocated BETWEEN 0 AND quantity),
  CHECK ((grading_company IS NULL) = (grade IS NULL)),
  FOREIGN KEY (place_id, user_id) REFERENCES portfolio.place (place_id, user_id) ON DELETE SET NULL (place_id),
  CONSTRAINT holding_version_key UNIQUE NULLS NOT DISTINCT (user_id, variant_id, lang_code, condition_code, grading_company, grade)
);
CREATE INDEX ON portfolio.holding (variant_id);
CREATE INDEX ON portfolio.holding (place_id);
CREATE TABLE portfolio.holding_photo (
  photo_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  holding_id bigint NOT NULL REFERENCES portfolio.holding ON DELETE CASCADE,
  file_name  text NOT NULL UNIQUE CHECK (file_name ~ '^[a-z0-9-]+\.[a-z0-9]+$'),
  added_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON portfolio.holding_photo (holding_id);
CREATE TABLE portfolio.import_batch (
  import_batch_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  file_name  text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON portfolio.import_batch (user_id);
CREATE TABLE portfolio.movement (
  movement_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  holding_id  bigint NOT NULL REFERENCES portfolio.holding ON DELETE CASCADE,
  delta       integer NOT NULL CHECK (delta <> 0),
  kind        text NOT NULL CHECK (kind IN ('purchase','pack','trade','gift','sale','loss','correction')),
  occurred_on date NOT NULL DEFAULT current_date,
  unit_price  numeric(12,2) CHECK (unit_price >= 0),
  currency    char(3) CHECK (currency ~ '^[A-Z]{3}$'),
  note        text,
  import_batch_id bigint REFERENCES portfolio.import_batch ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((unit_price IS NULL) = (currency IS NULL)),
  CONSTRAINT movement_price_ck CHECK (unit_price IS NULL OR (kind = 'purchase' AND delta > 0)) -- only what was paid
);
CREATE INDEX ON portfolio.movement (holding_id, occurred_on);
CREATE INDEX ON portfolio.movement (occurred_on);
CREATE INDEX ON portfolio.movement (import_batch_id) WHERE import_batch_id IS NOT NULL;

-- ---------- portfolio: collections ----------
CREATE TABLE portfolio.custom_set ( -- a list of cards made by the user, to complete like an expansion
  custom_set_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  name          text NOT NULL CHECK (btrim(name) <> ''),
  description   text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name),
  UNIQUE (custom_set_id, user_id)
);
CREATE TABLE portfolio.custom_set_card ( -- one place for each printing, filled by any version, language and condition
  custom_set_id bigint NOT NULL REFERENCES portfolio.custom_set ON DELETE CASCADE,
  printing_id   bigint NOT NULL REFERENCES catalog.printing ON DELETE RESTRICT,
  position      integer NOT NULL CHECK (position > 0), -- the order of the places
  PRIMARY KEY (custom_set_id, printing_id)
);
CREATE INDEX ON portfolio.custom_set_card (printing_id);
CREATE TABLE portfolio.collection (
  collection_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  game_id     smallint REFERENCES catalog.game,
  name        text NOT NULL CHECK (btrim(name) <> ''),
  description text,
  hue         smallint CHECK (hue BETWEEN 0 AND 360),
  place_id    bigint,
  followed_set_id bigint, -- the set to complete: only its cards are accepted
  custom_set_id   bigint, -- or the custom set to complete: only the cards of its list are accepted
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name),
  UNIQUE (collection_id, user_id),
  FOREIGN KEY (place_id, user_id) REFERENCES portfolio.place (place_id, user_id) ON DELETE SET NULL (place_id),
  CONSTRAINT collection_followed_set_ck CHECK (followed_set_id IS NULL OR game_id IS NOT NULL),
  CONSTRAINT collection_followed_set_game_fk FOREIGN KEY (followed_set_id, game_id)
    REFERENCES catalog.card_set (set_id, game_id) ON DELETE SET NULL (followed_set_id),
  CONSTRAINT collection_custom_set_ck CHECK (custom_set_id IS NULL OR game_id IS NULL), -- so it cannot follow an expansion too
  CONSTRAINT collection_custom_set_fk FOREIGN KEY (custom_set_id, user_id)
    REFERENCES portfolio.custom_set (custom_set_id, user_id) ON DELETE SET NULL (custom_set_id)
);
CREATE INDEX ON portfolio.collection (place_id);
CREATE INDEX ON portfolio.collection (followed_set_id);
CREATE INDEX ON portfolio.collection (custom_set_id);
CREATE TABLE portfolio.collection_item (
  collection_id bigint NOT NULL REFERENCES portfolio.collection ON DELETE CASCADE,
  holding_id    bigint NOT NULL REFERENCES portfolio.holding ON DELETE CASCADE,
  quantity      integer NOT NULL CHECK (quantity > 0),
  added_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, holding_id)
);
CREATE INDEX ON portfolio.collection_item (holding_id);
CREATE TABLE portfolio.binder_pocket ( -- one pocket for each version, with its copies in every language and condition
  collection_id bigint NOT NULL REFERENCES portfolio.collection ON DELETE CASCADE,
  page          smallint NOT NULL CHECK (page >= 1),
  pocket        smallint NOT NULL CHECK (pocket BETWEEN 1 AND 9),
  variant_id    bigint NOT NULL REFERENCES catalog.printing_variant ON DELETE RESTRICT,
  PRIMARY KEY (collection_id, page, pocket),
  CONSTRAINT binder_pocket_version_key UNIQUE (collection_id, variant_id) DEFERRABLE -- checked at the end of a statement, so one UPDATE can swap two cards
);
CREATE INDEX ON portfolio.binder_pocket (variant_id);

-- ---------- portfolio: wishes, alerts, trades, filters ----------
CREATE TABLE portfolio.wishlist_item ( -- one row for each copy that the user wants
  wishlist_item_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  printing_id     bigint NOT NULL REFERENCES catalog.printing ON DELETE RESTRICT,
  variant_id      bigint, -- variant, language and condition can be empty: not chosen, any is fine
  lang_code       text REFERENCES catalog.language,
  condition_code  text REFERENCES market.card_condition,
  max_price       numeric(12,2) CHECK (max_price > 0), -- the most that the user wants to pay for this copy
  currency        char(3) CHECK (currency ~ '^[A-Z]{3}$'),
  kind            text CHECK (kind IN ('purchase','pack','trade','gift')), -- kind, paid_price and collection_id prepare the form
  paid_price      numeric(12,2) CHECK (paid_price >= 0),
  paid_currency   char(3) CHECK (paid_currency ~ '^[A-Z]{3}$'),
  collection_id   bigint,
  note            text,
  triggered_on    date, -- filled when the price reaches the limit
  triggered_price numeric(12,2),
  read_at         timestamptz,
  added_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (variant_id, printing_id) REFERENCES catalog.printing_variant (variant_id, printing_id) ON DELETE RESTRICT,
  FOREIGN KEY (collection_id, user_id) REFERENCES portfolio.collection (collection_id, user_id) ON DELETE SET NULL (collection_id),
  CHECK ((max_price IS NULL) = (currency IS NULL)),
  CHECK ((paid_price IS NULL) = (paid_currency IS NULL)),
  CHECK ((triggered_on IS NULL) = (triggered_price IS NULL)),
  CHECK (triggered_on IS NULL OR max_price IS NOT NULL)
);
CREATE INDEX ON portfolio.wishlist_item (user_id);
CREATE INDEX ON portfolio.wishlist_item (printing_id);
CREATE INDEX ON portfolio.wishlist_item (variant_id);
CREATE INDEX ON portfolio.wishlist_item (collection_id);
CREATE TABLE portfolio.price_alert (
  price_alert_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  variant_id      bigint NOT NULL REFERENCES catalog.printing_variant ON DELETE RESTRICT,
  direction       text NOT NULL CHECK (direction IN ('above','below')),
  threshold       numeric(12,2) NOT NULL CHECK (threshold > 0),
  currency        char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  is_active       boolean NOT NULL DEFAULT true,
  triggered_on    date,
  triggered_price numeric(12,2),
  read_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((triggered_on IS NULL) = (triggered_price IS NULL)),
  UNIQUE (user_id, variant_id, direction)
);
CREATE INDEX ON portfolio.price_alert (variant_id);
CREATE TABLE portfolio.trade_exclusion ( -- variants left out of the duplicates to trade
  user_id    bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  variant_id bigint NOT NULL REFERENCES catalog.printing_variant ON DELETE RESTRICT,
  PRIMARY KEY (user_id, variant_id)
);
CREATE INDEX ON portfolio.trade_exclusion (variant_id);
CREATE TABLE portfolio.saved_filter (
  saved_filter_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  name       text NOT NULL CHECK (btrim(name) <> ''),
  criteria   jsonb NOT NULL CHECK (jsonb_typeof(criteria) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

-- ---------- portfolio: notices and daily value ----------
CREATE TABLE portfolio.set_notification (
  user_id bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  set_id  bigint NOT NULL REFERENCES catalog.card_set ON DELETE CASCADE,
  kind    text NOT NULL CHECK (kind IN ('announced','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  PRIMARY KEY (user_id, set_id, kind)
);
CREATE TABLE portfolio.set_reminder ( -- single sets whose release the user wants to be told about
  user_id bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  set_id  bigint NOT NULL REFERENCES catalog.card_set ON DELETE CASCADE,
  PRIMARY KEY (user_id, set_id)
);
CREATE TABLE portfolio.value_daily (
  user_id      bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  game_id      smallint NOT NULL REFERENCES catalog.game,
  day          date NOT NULL,
  cards        integer NOT NULL CHECK (cards >= 0),
  priced_cards integer NOT NULL CHECK (priced_cards BETWEEN 0 AND cards),
  total_value  numeric(14,2) NOT NULL, -- always in euro, converted when it is shown
  PRIMARY KEY (user_id, game_id, day)
);

-- ---------- rules ----------
-- Refuses a new user while the registration is closed. The first user becomes administrator.
CREATE FUNCTION auth.check_registration() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER registration_check BEFORE INSERT ON portfolio.app_user
  FOR EACH ROW EXECUTE FUNCTION auth.check_registration();

-- Only an account that is already closed can be removed for good, so never the one of the administrator
CREATE FUNCTION portfolio.refuse_open_account_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'the account is still open'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'open_account_ck';
END $$;
CREATE TRIGGER open_account_delete BEFORE DELETE ON portfolio.app_user
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL) EXECUTE FUNCTION portfolio.refuse_open_account_delete();

CREATE FUNCTION portfolio.mark_value_due(p_user bigint, p_day date) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_due date;
BEGIN
  -- the lock makes the changes of one user wait for each other
  SELECT value_due_from INTO v_due FROM portfolio.app_user WHERE user_id = p_user FOR NO KEY UPDATE;
  IF p_day < v_due THEN
    UPDATE portfolio.app_user SET value_due_from = p_day WHERE user_id = p_user;
  END IF;
END $$;

CREATE FUNCTION portfolio.apply_movement() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER movement_apply AFTER INSERT OR UPDATE OR DELETE ON portfolio.movement
  FOR EACH ROW EXECUTE FUNCTION portfolio.apply_movement();

CREATE FUNCTION portfolio.before_holding_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM portfolio.mark_value_due(OLD.user_id, (SELECT min(occurred_on) FROM portfolio.movement WHERE holding_id = OLD.holding_id));
  RETURN OLD;
END $$;
CREATE TRIGGER holding_delete BEFORE DELETE ON portfolio.holding
  FOR EACH ROW EXECUTE FUNCTION portfolio.before_holding_delete();

-- when the last copy of a version becomes another version, its pocket goes with it, or away if the other one has a pocket or there is no other one
CREATE FUNCTION portfolio.move_pocket(p_collection bigint, p_from bigint, p_to bigint) RETURNS void LANGUAGE plpgsql AS $$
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

-- another variant, language or condition can have another price on every past day
CREATE FUNCTION portfolio.after_holding_change() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER holding_change AFTER UPDATE OF variant_id, lang_code, condition_code ON portfolio.holding
  FOR EACH ROW WHEN ((OLD.variant_id, OLD.lang_code, OLD.condition_code) IS DISTINCT FROM (NEW.variant_id, NEW.lang_code, NEW.condition_code))
  EXECUTE FUNCTION portfolio.after_holding_change();

CREATE FUNCTION portfolio.check_collection_item() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER collection_item_check BEFORE INSERT OR UPDATE ON portfolio.collection_item
  FOR EACH ROW EXECUTE FUNCTION portfolio.check_collection_item();

CREATE FUNCTION portfolio.check_collection_change() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER collection_change BEFORE UPDATE OF user_id, game_id, followed_set_id, custom_set_id ON portfolio.collection
  FOR EACH ROW EXECUTE FUNCTION portfolio.check_collection_change();

-- a card cannot leave a custom set while a collection that completes the set holds copies of it
-- when the whole set is deleted the foreign key has already freed its collections, so nothing is refused
CREATE FUNCTION portfolio.check_custom_set_change() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER custom_set_card_gone AFTER DELETE ON portfolio.custom_set_card
  REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION portfolio.check_custom_set_change();
CREATE TRIGGER custom_set_card_changed AFTER UPDATE ON portfolio.custom_set_card
  REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION portfolio.check_custom_set_change();

CREATE FUNCTION portfolio.apply_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('DELETE','UPDATE') THEN
    UPDATE portfolio.holding SET allocated = allocated - OLD.quantity WHERE holding_id = OLD.holding_id;
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN
    UPDATE portfolio.holding SET allocated = allocated + NEW.quantity WHERE holding_id = NEW.holding_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER collection_item_apply AFTER INSERT OR UPDATE OR DELETE ON portfolio.collection_item
  FOR EACH ROW EXECUTE FUNCTION portfolio.apply_allocation();

-- a pocket goes away with the last copy of its version
CREATE FUNCTION portfolio.empty_pockets() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER collection_item_gone AFTER DELETE ON portfolio.collection_item
  REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION portfolio.empty_pockets();

-- copies moved to another record, for example when two records of a card are joined, or to another collection
CREATE FUNCTION portfolio.after_item_moved() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM portfolio.move_pocket(OLD.collection_id, a.variant_id, CASE WHEN NEW.collection_id = OLD.collection_id THEN b.variant_id END)
     FROM portfolio.holding a, portfolio.holding b WHERE a.holding_id = OLD.holding_id AND b.holding_id = NEW.holding_id;
  RETURN NULL;
END $$;
CREATE TRIGGER collection_item_moved AFTER UPDATE OF collection_id, holding_id ON portfolio.collection_item
  FOR EACH ROW EXECUTE FUNCTION portfolio.after_item_moved();

CREATE FUNCTION portfolio.check_pocket() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER binder_pocket_check BEFORE INSERT OR UPDATE OF collection_id, variant_id ON portfolio.binder_pocket
  FOR EACH ROW EXECUTE FUNCTION portfolio.check_pocket();

-- ---------- value ----------
-- exchange_rate always uses EUR as base (1 EUR = rate units of quote), like the ECB reference rates
CREATE FUNCTION market.convert(p_amount numeric, p_from char(3), p_to char(3), p_day date)
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN p_from = p_to THEN p_amount ELSE p_amount
    / CASE WHEN p_from = 'EUR' THEN 1 ELSE (SELECT rate FROM market.exchange_rate WHERE base='EUR' AND quote=p_from AND rate_on<=p_day ORDER BY rate_on DESC LIMIT 1) END
    * CASE WHEN p_to   = 'EUR' THEN 1 ELSE (SELECT rate FROM market.exchange_rate WHERE base='EUR' AND quote=p_to   AND rate_on<=p_day ORDER BY rate_on DESC LIMIT 1) END
  END
$$;
CREATE FUNCTION portfolio.snapshot_value(p_user bigint, p_day date) RETURNS void LANGUAGE sql AS $$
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
-- Takes the days to compute and returns the first one. Changes that arrive later mark their days for the next refresh.
-- One refresh per user at a time: the caller holds pg_advisory_lock(7, user_id::integer) from here to the end of refresh_value.
CREATE FUNCTION portfolio.start_value_refresh(p_user bigint, p_until date) RETURNS date LANGUAGE sql AS $$
  UPDATE portfolio.app_user
     SET value_running_from = least(value_running_from, value_due_from), value_due_from = greatest(value_due_from, p_until + 1)
   WHERE user_id = p_user
  RETURNING value_running_from;
$$;
-- Computes the days taken by start_value_refresh, one per transaction. Days before the first saved price are skipped.
CREATE PROCEDURE portfolio.refresh_value(p_user bigint, p_until date) LANGUAGE plpgsql AS $$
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
-- The price of a variant in the prices loaded for that day, or NULL when there is none
CREATE FUNCTION market.price_on(p_variant bigint, p_day date, p_currency char(3), p_preferred_source smallint)
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT round(market.convert(pc.reference_price, pc.currency, p_currency, p_day), 2)
    FROM market.price_current pc
   WHERE pc.variant_id = p_variant AND pc.captured_on = p_day
     AND pc.lang_code IS NULL AND pc.condition_code IS NULL
   ORDER BY (pc.source_id = p_preferred_source) DESC NULLS LAST, pc.source_id
   LIMIT 1
$$;
-- Turns off the active alerts that the prices of p_day have reached, and records date and price. Does the same
-- for the wishes whose highest price is reached. Returns how many. A deleted account waits until it comes back.
CREATE FUNCTION portfolio.fire_price_alerts(p_day date) RETURNS integer LANGUAGE sql AS $$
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

-- ---------- portable export ----------
-- Describes every holding with readable keys, so it stays valid if the catalogue is rebuilt with new ids
CREATE VIEW portfolio.holding_export AS
SELECT u.username AS user_name, g.code AS game, s.region AS set_region, s.slug AS set_slug, p.collector_number AS collector_number,
       c.name AS card_name, r.code AS rarity, p.art_key AS art_key, v.finish AS finish, v.edition AS edition,
       v.detail AS detail, v.size AS size, h.lang_code AS card_language, h.condition_code AS condition,
       h.grading_company AS grading_company, h.grade AS grade, h.quantity AS quantity,
       l.name AS place, h.place_note AS place_note,
       (SELECT jsonb_object_agg(k.name, i.quantity) FROM portfolio.collection_item i
          JOIN portfolio.collection k USING (collection_id) WHERE i.holding_id = h.holding_id) AS collections,
       (SELECT jsonb_agg(jsonb_build_object('date', m.occurred_on, 'delta', m.delta, 'kind', m.kind, 'unit_price', m.unit_price, 'currency', m.currency) ORDER BY m.occurred_on, m.movement_id)
          FROM portfolio.movement m WHERE m.holding_id = h.holding_id) AS movements,
       (SELECT jsonb_agg(f.file_name ORDER BY f.photo_id) FROM portfolio.holding_photo f WHERE f.holding_id = h.holding_id) AS photos
  FROM portfolio.holding h
  JOIN portfolio.app_user u USING (user_id)
  JOIN catalog.printing_variant v USING (variant_id)
  JOIN catalog.printing p USING (printing_id)
  JOIN catalog.card c USING (card_id)
  JOIN catalog.card_set s USING (set_id)
  JOIN catalog.game g ON g.game_id = p.game_id
  LEFT JOIN catalog.rarity r USING (rarity_id)
  LEFT JOIN portfolio.place l ON l.place_id = h.place_id;

-- migrate:down
DROP SCHEMA auth, portfolio, market, catalog, ingest CASCADE;
DROP EXTENSION pg_trgm;
