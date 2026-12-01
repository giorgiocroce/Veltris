#!/bin/sh
# Avvio "tutto in uno" per l'anteprima online (Render, piano gratuito): PostgreSQL, API e interfaccia nello stesso container.
# Il database vive nel container: a ogni riavvio viene ricreato con i dati dimostrativi. Non usare per dati reali.
# Le password sono generate a ogni avvio e non lasciano mai il container.
set -e
PGDATA=/var/lib/postgresql/data
rnd() { node -e "process.stdout.write(require('crypto').randomBytes(18).toString('hex'))"; }
PGPASS=$(rnd); OWNER=$(rnd); APP=$(rnd)

mkdir -p "$PGDATA" /tmp/veltris-storage && chown -R postgres "$PGDATA" && chown -R veltris /tmp/veltris-storage
printf '%s' "$PGPASS" > /tmp/pgpass && chown postgres /tmp/pgpass
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  gosu postgres initdb -D "$PGDATA" --username=postgres --pwfile=/tmp/pgpass --auth=scram-sha-256 >/dev/null
fi
rm -f /tmp/pgpass
gosu postgres pg_ctl -D "$PGDATA" -w -o "-c listen_addresses=127.0.0.1 -c shared_buffers=32MB -c max_connections=40 -c work_mem=4MB" start >/dev/null
export PGPASSWORD="$PGPASS"
psql -q -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -v o="$OWNER" -v a="$APP" <<'SQL'
SELECT 'CREATE ROLE veltris LOGIN CREATEROLE' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='veltris') \gexec
SELECT 'CREATE ROLE veltris_app LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='veltris_app') \gexec
ALTER ROLE veltris PASSWORD :'o';
ALTER ROLE veltris_app PASSWORD :'a';
SELECT 'CREATE DATABASE veltris OWNER veltris' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='veltris') \gexec
SQL
unset PGPASSWORD

export DATABASE_URL="postgresql://veltris:${OWNER}@127.0.0.1:5432/veltris"
export APP_DATABASE_URL="postgresql://veltris_app:${APP}@127.0.0.1:5432/veltris"
export STORAGE_DIR=/tmp/veltris-storage STORAGE_ENCRYPTION_KEY=$(rnd) API_PORT=4000 SEED_DEMO=true
export NODE_OPTIONS="--max-old-space-size=200"

cd /app/packages/db
node node_modules/prisma/build/index.js migrate deploy
node dist/setup.js
node /app/apps/worker/dist/main.js --once

cd /app
gosu veltris node apps/api/dist/main.js &
cd /app/apps/web
exec gosu veltris node node_modules/next/dist/bin/next start -p "${PORT:-3000}"
