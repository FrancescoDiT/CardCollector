-- migrate:up
CREATE INDEX printing_place_idx ON catalog.printing (set_id, collector_number, card_id) WHERE retired_on IS NULL;

-- migrate:down
DROP INDEX catalog.printing_place_idx;
