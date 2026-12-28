#!/usr/bin/env bash
# Runs the privacy and booking tests on a throwaway local Postgres (needs PostgreSQL 15+).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
bin=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
bin=${bin:-$(pg_config --bindir)}
d=$(mktemp -d); trap '"$bin/pg_ctl" -D "$d/db" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$d"' EXIT
"$bin/initdb" -D "$d/db" -U postgres >/dev/null
"$bin/pg_ctl" -D "$d/db" -o "-k $d -c listen_addresses=''" -l "$d/log" -w start >/dev/null
for f in "$here/stub.sql" "$here"/../migrations/*.sql "$here/privacy.sql"; do
  "$bin/psql" -q -v ON_ERROR_STOP=1 -h "$d" -U postgres -f "$f" >/dev/null
done
echo "All database tests passed."
