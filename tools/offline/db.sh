#!/bin/sh
# Starts a throwaway Postgres with the parts of a Supabase database that the
# migrations touch, then applies the real migrations. Usage: db.sh <dir> <port>
set -e
DIR=$1; PORT=$2; HERE=$(cd "$(dirname "$0")" && pwd)
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
RUN=""; [ "$(id -u)" = 0 ] && RUN="runuser -u postgres --"
[ -f "$DIR/postmaster.pid" ] && $RUN "$BIN/pg_ctl" -D "$DIR" -m immediate stop >/dev/null 2>&1 || true
rm -rf "$DIR"; mkdir -p "$DIR"; [ -n "$RUN" ] && chown postgres "$DIR"; chmod 700 "$DIR"
$RUN "$BIN/initdb" -D "$DIR" -U postgres -A trust >/dev/null
$RUN "$BIN/pg_ctl" -D "$DIR" -l "$DIR/log" -o "-p $PORT -k /tmp -c fsync=off -c listen_addresses=127.0.0.1" -w start >/dev/null
Q="psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PORT -U postgres"
$Q -f "$HERE/supabase-stub.sql"
for f in "$HERE"/../../supabase/migrations/*.sql; do $Q -1 -f "$f"; done
