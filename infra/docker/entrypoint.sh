#!/bin/sh
# Costruisce le variabili di connessione a partire dai segreti generati al primo avvio (volume "secrets"),
# così nessuna password è scritta nel codice o nel file compose.
set -e
S=${SECRETS_DIR:-/run/veltris}
if [ -f "$S/db_password" ]; then
  DBP=$(cat "$S/db_password"); APPP=$(cat "$S/app_db_password")
  DB_HOST=${DB_HOST:-db}; DB_NAME=${DB_NAME:-veltris}
  export DATABASE_URL="postgresql://veltris:${DBP}@${DB_HOST}:5432/${DB_NAME}"
  export APP_DATABASE_URL="postgresql://veltris_app:${APPP}@${DB_HOST}:5432/${DB_NAME}"
  [ -f "$S/storage_key" ] && export STORAGE_ENCRYPTION_KEY=$(cat "$S/storage_key")
fi
exec "$@"
