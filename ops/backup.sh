#!/usr/bin/env bash
# Usage: backup.sh now | update | schedule | status | verify
# "now" makes one backup, "verify" restores the latest one into a temporary database.
# "update" is "now" for ops/update.sh: its backup stays for 30 days, and no later one of the same day replaces it.
# "schedule" makes one every night and verifies it on Sundays.
# The first three write how they ended in ingest.sync_run, where the app reads it.
set -euo pipefail

root=${BACKUP_ROOT:-/backups}
time_of_day=${BACKUP_TIME:-04:00}
max_age=172800 # two days, in seconds

counts_sql="SELECT json_build_object(
  'users',     (SELECT count(*) FROM portfolio.app_user),
  'cards',     (SELECT count(*) FROM catalog.card),
  'printings', (SELECT count(*) FROM catalog.printing),
  'prices',    (SELECT count(*) FROM market.price_history),
  'owned',     (SELECT coalesce(sum(quantity), 0) FROM portfolio.holding),
  'movements', (SELECT coalesce(sum(delta), 0) FROM portfolio.movement))"

tmp=
cleanup() { if [ -n "$tmp" ]; then rm -rf "$tmp"; fi; }

make_backup() { # "update" keeps one more copy
  local day
  day=$(date +%F)
  mkdir -p "$root/daily" "$root/weekly" "$root/monthly" "$root/updates"
  exec 9> "$root/.lock"; flock 9 # two backups never write at the same moment
  find "$root" -maxdepth 2 -type d \( -name '.partial-*' -o -name '20*.new' \) -mmin +720 -exec rm -rf {} +
  tmp=$(mktemp -d "$root/.partial-XXXXXX")
  trap cleanup EXIT

  # open sessions stay out of the backup: after a restore everyone signs in again
  pg_dump -Fc -Z zstd --exclude-table-data=auth.session -f "$tmp/database.dump"
  pg_restore --list "$tmp/database.dump" > /dev/null
  pg_dumpall --globals-only > "$tmp/roles.sql"
  psql -XqAt -v ON_ERROR_STOP=1 -c "$counts_sql" > "$tmp/counts.json"
  psql -Xq -v ON_ERROR_STOP=1 \
    -c "\copy (SELECT * FROM portfolio.holding_export) TO '$tmp/holdings.csv' CSV HEADER"
  (cd "$tmp" && sha256sum database.dump roles.sql counts.json holdings.csv > SHA256SUMS)

  if [ "${1:-}" = update ]; then publish "$tmp" "$root/updates/$(date +%F-%H%M%S)"; fi
  publish "$tmp" "$root/daily/$day"
  if [ "$(date +%u)" = 7 ]; then publish "$tmp" "$root/weekly/$day"; fi
  if [ "$(date +%d)" = 01 ]; then publish "$tmp" "$root/monthly/$day"; fi
  prune daily 7
  prune weekly 4
  prune monthly 12
  find "$root/updates" -mindepth 1 -maxdepth 1 -type d -mtime +30 -exec rm -rf {} +
  date +%s > "$root/last_success"
  echo "backup $day done"
}

publish() { # source, destination
  rm -rf "$2.new"
  cp -R "$1" "$2.new"
  chown -R --reference="$root" "$2.new" # the owner of the folder can read every backup
  rm -rf "$2"
  mv "$2.new" "$2"
}

prune() { # folder, number to keep
  find "$root/$1" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' | sort | head -n "-$2" |
    while IFS= read -r old; do rm -rf "$old"; done
}

age() {
  local last=0
  if [ -s "$root/last_success" ]; then last=$(cat "$root/last_success"); fi
  echo $(( $(date +%s) - last ))
}

verify() {
  local latest expected found free needed
  latest=$(find "$root/daily" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' | sort | tail -n 1)
  [ -n "$latest" ] || { echo "no backup found" >&2; exit 1; }
  (cd "$latest" && sha256sum --quiet -c SHA256SUMS)
  dropdb --if-exists --force restore_test # a test that was stopped can still hold it
  # the copy goes on the disk of the database: when that is full PostgreSQL stops, and cannot start again until somebody makes space
  free=$(df --output=avail -B1M "$root" | tail -n 1)
  needed=$(psql -XqAt -v ON_ERROR_STOP=1 -c "SELECT 1024 + 2 * pg_database_size(current_database()) / 1048576")
  [ "$free" -ge "$needed" ] || { echo "the test needs $needed MB on the disk, and only $((free)) are free" >&2; exit 1; }
  createdb -T template0 restore_test
  trap 'dropdb --if-exists --force restore_test' EXIT
  pg_restore --exit-on-error --no-owner -d restore_test "$latest/database.dump"
  expected=$(cat "$latest/counts.json")
  found=$(psql -XqAt -v ON_ERROR_STOP=1 -d restore_test -c "$counts_sql")
  [ "$expected" = "$found" ] || { echo "mismatch: $expected / $found" >&2; exit 1; }
  echo "restore of $(basename "$latest") verified: $found"
}

run() { # backup or restore_test, "update" for a backup that stays
  local started output status=ok
  started=$(date +%s)
  output=$("$BASH" "$0" "_$1" "${2:-}" 2>&1) || status=failed
  echo "$output"
  if [ "$1" = restore_test ]; then echo "$status" > "$root/last_verify" || true; fi
  if [ "$status" = ok ]; then output=; fi
  psql -Xq -v ON_ERROR_STOP=1 -v job="$1" -v status="$status" -v started="$started" -v error="${output:0:500}" <<< "
    INSERT INTO ingest.sync_run (job, status, started_at, finished_at, error)
    VALUES (:'job', :'status', to_timestamp(:started), now(), nullif(:'error', ''))" ||
    echo "the result is not in the database" >&2
  [ "$status" = ok ] || { echo "$1 failed" >&2; return 1; }
}

nightly() {
  run backup || return 0
  if [ "$(date +%u)" = 7 ]; then run restore_test || true; fi
}

case ${1:-} in
  now) run backup ;;
  update) run backup update ;;
  verify) run restore_test ;;
  _backup) make_backup "${2:-}" ;;
  _restore_test) verify ;;
  status) [ "$(age)" -lt "$max_age" ] && ! grep -qs failed "$root/last_verify" ;;
  schedule)
    while true; do
      until pg_isready -q; do sleep 2; done # after a reboot Docker starts db and backup together
      last=$(date -d "today $time_of_day" +%s)
      if [ "$last" -gt "$(date +%s)" ]; then last=$(date -d "yesterday $time_of_day" +%s); fi
      # catch up at start-up when the server was off at backup time
      if [ "$(age)" -gt $(( $(date +%s) - last )) ]; then nightly; fi
      next=$(date -d "today $time_of_day" +%s)
      if [ "$next" -le "$(date +%s)" ]; then next=$(date -d "tomorrow $time_of_day" +%s); fi
      sleep $(( next - $(date +%s) ))
      nightly
    done ;;
  *) echo "usage: backup.sh now|update|schedule|status|verify" >&2; exit 2 ;;
esac
