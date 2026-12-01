#!/bin/sh
# Genera, solo se mancano, le password del database e la chiave di cifratura dei documenti.
# Restano nel volume docker "secrets": non sono nel codice e non cambiano ai riavvii successivi.
set -e
S=${SECRETS_DIR:-/run/veltris}
mkdir -p "$S"
for f in db_password app_db_password storage_key; do
  if [ ! -s "$S/$f" ]; then
    node -e "process.stdout.write(require('crypto').randomBytes(24).toString('hex'))" > "$S/$f"
    echo "segreto generato: $f"
  fi
done
chmod 644 "$S"/*
