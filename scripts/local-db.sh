#!/usr/bin/env bash
# Starts a throwaway local PostgreSQL 16 cluster, applies the Supabase shim
# (tests/db/supabase-shim.sql) and every migration. LOCAL TESTING ONLY.
# Usage: bash scripts/local-db.sh [reset]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="${LOCAL_PGDATA:-$ROOT/.localdb}"
PORT="${LOCAL_PGPORT:-54329}"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then RUN_AS=(runuser -u postgres --); fi

if [ "${1:-}" = "reset" ] && [ -d "$DATA" ]; then
  "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null 2>&1 || true
  rm -rf "$DATA"
fi
if [ ! -d "$DATA" ]; then
  mkdir -p "$DATA"
  [ "$(id -u)" = "0" ] && chown postgres:postgres "$DATA"
  "${RUN_AS[@]}" "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null
fi
if ! "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1; then
  "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp" -l "$DATA/server.log" start >/dev/null
fi
PSQL=(psql -h 127.0.0.1 -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -d postgres -c "drop database if exists garitech_test" -c "create database garitech_test"
"${PSQL[@]}" -d garitech_test -f "$ROOT/tests/db/supabase-shim.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "applying $(basename "$f")"
  "${PSQL[@]}" -d garitech_test -f "$f"
done
echo "DATABASE_URL=postgres://postgres@127.0.0.1:$PORT/garitech_test"
