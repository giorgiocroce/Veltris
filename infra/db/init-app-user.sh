#!/bin/sh
# Eseguito da PostgreSQL solo alla prima inizializzazione del volume dati:
# crea l'utente applicativo (soggetto a Row Level Security) con la password generata al primo avvio.
set -e
APPP=$(cat /run/veltris/app_db_password)
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v appp="$APPP" <<'SQL'
CREATE ROLE veltris_app LOGIN PASSWORD :'appp';
GRANT CONNECT ON DATABASE veltris TO veltris_app;
GRANT USAGE ON SCHEMA public TO veltris_app;
SQL
