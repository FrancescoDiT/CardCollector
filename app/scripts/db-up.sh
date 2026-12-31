#!/bin/sh
# Starts the database for the development, compose.dev.yaml, with the two roles and all the migrations. Again after a new migration: it applies only what
# is missing, and writes db/schema.sql.
set -eu
cd "$(dirname "$0")/../.."
compose="docker compose -f compose.dev.yaml"
$compose up -d --wait
$compose exec -T -e APP_DB_PASSWORD=testonly -e JOBS_DB_PASSWORD=testonly db psql -Xq -v ON_ERROR_STOP=1 -U cardcollector < ops/roles.sql
docker run --rm --network cardcollector-dev_default -v "$PWD/db:/db" amacneil/dbmate:2.39.0 \
    --url "postgres://cardcollector:testonly@db:5432/cardcollector?sslmode=disable" migrate --strict
