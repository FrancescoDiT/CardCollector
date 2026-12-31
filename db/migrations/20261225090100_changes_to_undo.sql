-- migrate:up
CREATE TABLE portfolio.change ( -- what a person did, for as long as it can be undone
  user_id   bigint NOT NULL REFERENCES portfolio.app_user ON DELETE CASCADE,
  change_id uuid NOT NULL,        -- made by the browser, so the same call sent twice is saved once
  operation text NOT NULL,        -- name of the contract, for example 'copies.add'
  before    jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(before) = 'object'), -- what the undo needs, written by the app
  answer    jsonb,                -- the data of the answer, for the same call sent twice
  made_at   timestamptz NOT NULL DEFAULT clock_timestamp(), -- after the lock. now() is the start of the transaction, before the wait
  undone_at timestamptz,
  PRIMARY KEY (user_id, change_id)
);
CREATE INDEX ON portfolio.change (made_at);

-- migrate:down
DROP TABLE portfolio.change;
