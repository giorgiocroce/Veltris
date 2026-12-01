#!/bin/sh
# Applica le migrazioni, abilita l'utente applicativo alla Row Level Security e, su database vuoto, carica la demo.
set -e
cd /app/packages/db
node node_modules/prisma/build/index.js migrate deploy
node dist/setup.js
