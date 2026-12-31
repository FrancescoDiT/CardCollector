-- migrate:up
CREATE TABLE portfolio.import_draft (
  import_draft_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         bigint NOT NULL UNIQUE REFERENCES portfolio.app_user (user_id) ON DELETE CASCADE,
  file_name       text,
  content         text NOT NULL,             -- the text of the file, read again after a correction
  separator       text NOT NULL CHECK (separator IN (';', ',', E'\t')),
  has_header      boolean NOT NULL,
  fields          text[] NOT NULL,           -- the field of each column, NULL when it is not used
  month_first     boolean,                   -- the order of the dates, NULL until they say it (step 5)
  default_day     date NOT NULL,             -- these three when the file does not say it
  default_kind    text NOT NULL CHECK (default_kind IN ('purchase', 'pack', 'trade', 'gift')),
  default_currency char(3) NOT NULL CHECK (default_currency ~ '^[A-Z]{3}$'),
  import_batch_id bigint,                    -- written by the confirmation, see step 8
  turn            integer NOT NULL DEFAULT 1, -- grows by one at each change of the draft or of its rows
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON portfolio.import_draft (updated_at);

CREATE TABLE portfolio.import_draft_row (
  import_draft_id bigint NOT NULL REFERENCES portfolio.import_draft (import_draft_id) ON DELETE CASCADE,
  line            integer NOT NULL CHECK (line > 0),
  state           text NOT NULL CHECK (state IN ('ready', 'choose', 'missing', 'bad')),
  raw             jsonb NOT NULL CHECK (jsonb_typeof(raw) = 'object'),      -- the cells of the file, by field
  problems        jsonb NOT NULL CHECK (jsonb_typeof(problems) = 'array'),  -- [{"field": "price", "problem": "price"}]
  doubt           text CHECK (doubt IN ('many', 'conflict', 'code')),
  found_by        text CHECK (found_by IN ('code', 'name')),
  candidates      bigint[] NOT NULL,         -- cards to choose from, 50 at most
  fitting         integer NOT NULL CHECK (fitting >= cardinality(candidates)),
  printing_id     bigint,
  variant_id      bigint,
  lang_code       text NOT NULL REFERENCES catalog.language (lang_code),
  condition_code  text NOT NULL REFERENCES market.card_condition (condition_code),
  quantity        integer NOT NULL CHECK (quantity > 0),
  unit_price      numeric(12,2) CHECK (unit_price >= 0),
  currency        char(3),
  occurred_on     date NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('purchase', 'pack', 'trade', 'gift')),
  PRIMARY KEY (import_draft_id, line),
  CHECK ((unit_price IS NULL) = (currency IS NULL)),
  CHECK (unit_price IS NULL OR kind = 'purchase'),  -- as in movement (`movement_price_ck` of 04)
  CHECK (state <> 'ready' OR (variant_id IS NOT NULL AND problems = '[]'))
);

-- migrate:down
DROP TABLE portfolio.import_draft_row;
DROP TABLE portfolio.import_draft;
