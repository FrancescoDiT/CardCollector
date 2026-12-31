-- migrate:up
INSERT INTO ingest.source (code, name, base_url) VALUES ('ygojson', 'YGOJSON', 'https://github.com/iconmaster5326/YGOJSON');

-- migrate:down
DELETE FROM ingest.source WHERE code = 'ygojson';
