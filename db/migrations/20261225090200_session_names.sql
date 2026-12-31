-- migrate:up
ALTER TABLE auth.session
  ADD COLUMN browser text CHECK (browser <> '' AND length(browser) <= 40),
  ADD COLUMN system  text CHECK (system <> '' AND length(system) <= 40);
ALTER TABLE auth.registration ADD COLUMN seen_until timestamptz NOT NULL DEFAULT now();

-- migrate:down
ALTER TABLE auth.registration DROP COLUMN seen_until;
ALTER TABLE auth.session DROP COLUMN browser, DROP COLUMN system;
