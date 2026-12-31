#!/bin/sh
# Usage: install-db-tools.sh. Debian on amd64 or arm64, as root, like the default image of the runner.
# Installs the PostgreSQL 18 client from the repository of PostgreSQL, and the dbmate that production uses.
set -eu
dbmate=2.39.0
case $(dpkg --print-architecture) in
    amd64) checksum=a11ed8783821c7b43bb00b5e9a25ff01114826576077c496907830d691ed7b5c ;;
    arm64) checksum=288dab6e030e1269094fae9a0fd10a54e0b1271abe267ae09e700962fa4f60f3 ;;
    *) echo "There is no dbmate for this processor" >&2; exit 1 ;;
esac
binary=$(mktemp)
curl -fsSL --retry 5 --retry-all-errors -o "$binary" \
    "https://github.com/amacneil/dbmate/releases/download/v$dbmate/dbmate-linux-$(dpkg --print-architecture)"
echo "$checksum  $binary" | sha256sum -c - >/dev/null
install -m 755 "$binary" /usr/local/bin/dbmate
rm "$binary"

# apt accepts a package only when this key has signed its list
fingerprint=B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8
key=/etc/apt/keyrings/pgdg.asc
mkdir -p /etc/apt/keyrings
curl -fsSL --retry 5 --retry-all-errors -o "$key" https://www.postgresql.org/media/keys/ACCC4CF8.asc
if [ "$(gpg --show-keys --with-colons "$key" | awk -F: '$1 == "fpr" { print $10; exit }')" != "$fingerprint" ]; then
    echo "The key of the PostgreSQL repository is not the expected one" >&2
    exit 1
fi
. /etc/os-release
echo "deb [signed-by=$key] https://apt.postgresql.org/pub/repos/apt $VERSION_CODENAME-pgdg main" > /etc/apt/sources.list.d/pgdg.list
apt-get -qq -o Acquire::Retries=5 update
DEBIAN_FRONTEND=noninteractive apt-get -qq -o Acquire::Retries=5 install -y --no-install-recommends postgresql-client-18 >/dev/null

psql --version
pg_dump --version
dbmate --version
