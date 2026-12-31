#!/usr/bin/env bash
# Checks the migrations on an EMPTY test database. Never point it at real data.
# Needs PGHOST, PGUSER, PGPASSWORD and PGDATABASE.
set -euo pipefail
cd "$(dirname "$0")/.."

case $PGDATABASE in *_test) ;; *) echo "refusing to run on '$PGDATABASE': the name must end with _test" >&2; exit 1 ;; esac
export DATABASE_URL="postgres://$PGUSER:$PGPASSWORD@$PGHOST:5432/$PGDATABASE?sslmode=disable"
dbmate --wait-timeout 60s wait

dump_schema() { dbmate --schema-file "$1" dump > /dev/null; }
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT

echo "1. apply all migrations"
dbmate --no-dump-schema migrate --strict
echo "2. compare with db/schema.sql"
dump_schema "$work/after.sql"
diff -u -I '^-- Dumped ' db/schema.sql "$work/after.sql"
echo "3. undo and reapply the last migration"
dbmate --no-dump-schema rollback
dbmate --no-dump-schema migrate --strict
dump_schema "$work/again.sql"
diff -u -I '^-- Dumped ' db/schema.sql "$work/again.sql"
echo "4. database rules"
psql -Xq -v ON_ERROR_STOP=1 -f db/tests/rules.sql
echo "5. backup and restore"
export BACKUP_ROOT="$work/backups"
bash ops/backup.sh update
kept=$(sha256sum "$BACKUP_ROOT"/updates/*/database.dump)
bash ops/backup.sh now
[ "$kept" = "$(sha256sum "$BACKUP_ROOT"/updates/*/database.dump)" ] || { echo "a later backup has replaced the one before an update" >&2; exit 1; }
bash ops/backup.sh verify
df() { printf 'Avail\n10\n'; }; export -f df # a disk with 10 MB left
if said=$(bash ops/backup.sh verify 2>&1) || ! grep -q "10 are free" <<< "$said"; then echo "the restore test does not look at the space: $said" >&2; exit 1; fi
unset -f df
echo "all checks passed"
