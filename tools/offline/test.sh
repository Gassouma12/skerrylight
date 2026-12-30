#!/bin/sh
# Real migrations + real functions + Postgres, without Docker. Needs Postgres 15+ and Bun.
set -e
cd "$(dirname "$0")/../.."
export NO_PROXY=127.0.0.1,localhost DB_PORT=54329
tools/offline/db.sh "${TMPDIR:-/tmp}/skerry-db" $DB_PORT
bun tools/offline/server.ts & PID=$!
trap 'kill $PID 2>/dev/null' EXIT
sleep 2
node --test --test-concurrency=1 --test-force-exit "tests/online/*.test.ts"
