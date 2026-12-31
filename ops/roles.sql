-- Makes the two roles when they are missing, and gives them the passwords of .env.
-- It runs at every start, before the migrations, and before a restore on a new server.
\getenv app APP_DB_PASSWORD
\getenv jobs JOBS_DB_PASSWORD
SELECT format('CREATE ROLE %I', r) FROM unnest(ARRAY['cardcollector_app', 'cardcollector_jobs']) AS r
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) \gexec
ALTER ROLE cardcollector_app LOGIN PASSWORD :'app';
ALTER ROLE cardcollector_jobs LOGIN PASSWORD :'jobs';
