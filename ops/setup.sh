#!/bin/sh
# Prepares the server and ends: folders, roles, migrations. compose.zimaos.yaml runs it before the app, at the first start and at each update.
set -eu
for password in "$PGPASSWORD" "$APP_DB_PASSWORD" "$JOBS_DB_PASSWORD"; do
    case $password in
        "" | change-me* | *[!A-Za-z0-9]*) echo "Each of the three passwords needs a value of its own, with only letters and digits" >&2; exit 1 ;;
    esac
done

mkdir -p /data/photos/small /data/images /data/sources /data/prices /data/backups
chown 1000:1000 /data/photos /data/photos/small /data/images /data/sources   # the user of the app

psql -Xq -v ON_ERROR_STOP=1 -f /ops/roles.sql

export DATABASE_URL="postgres://$PGUSER:$PGPASSWORD@$PGHOST:5432/$PGDATABASE?sslmode=disable"
cd /
if [ "$(psql -XAtc "SELECT to_regclass('ingest.sync_run') IS NOT NULL")" = t ] && ! dbmate --no-dump-schema status --exit-code --quiet; then
    BACKUP_ROOT=/data/backups bash /ops/backup.sh update   # the data of before the new migrations
fi
dbmate --no-dump-schema --migration-lock migrate --strict
echo "ready"
