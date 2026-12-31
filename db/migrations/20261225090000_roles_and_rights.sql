-- migrate:up
DO $$ DECLARE r text; BEGIN -- on the server the service `roles` has made them already, in a database for the tests nobody has
  FOREACH r IN ARRAY ARRAY['cardcollector_app', 'cardcollector_jobs'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('CREATE ROLE %I', r); END IF;
  END LOOP;
END $$;
GRANT USAGE ON SCHEMA auth, catalog, ingest, market, portfolio TO cardcollector_app, cardcollector_jobs;

GRANT SELECT ON ALL TABLES IN SCHEMA catalog, ingest, market TO cardcollector_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth, portfolio TO cardcollector_app;
GRANT MAINTAIN ON portfolio.holding, portfolio.movement TO cardcollector_app; -- ANALYZE after an import (WU-52)
GRANT SELECT, INSERT, UPDATE, DELETE, MAINTAIN ON ALL TABLES IN SCHEMA catalog, ingest, market, portfolio TO cardcollector_jobs;
GRANT SELECT, DELETE ON auth.session TO cardcollector_jobs; -- only the ended ones (WU-54)

-- the same for the tables of the migrations to come
ALTER DEFAULT PRIVILEGES IN SCHEMA catalog, ingest, market GRANT SELECT ON TABLES TO cardcollector_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA auth, portfolio GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cardcollector_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA catalog, ingest, market, portfolio GRANT SELECT, INSERT, UPDATE, DELETE, MAINTAIN ON TABLES TO cardcollector_jobs;

-- migrate:down
DROP OWNED BY cardcollector_app, cardcollector_jobs; -- only their rights in this database. The roles stay
