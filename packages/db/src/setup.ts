/**
 * Preparazione del database all'avvio dell'installazione (eseguito dal servizio "setup" di docker compose):
 * 1. abilita l'utente applicativo al ruolo soggetto a Row Level Security;
 * 2. allinea il catalogo dei permessi;
 * 3. se il database è vuoto e SEED_DEMO=true, carica i dati dimostrativi. Non sovrascrive mai dati esistenti.
 * Le migrazioni vengono applicate prima, con `prisma migrate deploy`.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { syncPermissions } from './provision';

const APP_USER = process.env.APP_DB_USER || 'veltris_app';

async function main() {
  const prisma = new PrismaClient();
  try {
    if (!/^[a-z_][a-z0-9_]*$/.test(APP_USER)) throw new Error('APP_DB_USER non valido');
    const role = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_roles WHERE rolname = ${APP_USER}`;
    if (role[0].n) {
      await prisma.$executeRawUnsafe(`GRANT veltris_rls TO ${APP_USER}`);
      console.log(`setup: ${APP_USER} abilitato al ruolo veltris_rls (Row Level Security)`);
    } else {
      console.warn(`setup: utente ${APP_USER} non trovato: l'API non potrà connettersi con l'utente applicativo`);
    }
    await syncPermissions(prisma);
    const tenants = await prisma.tenant.count();
    if (tenants === 0 && process.env.SEED_DEMO === 'true') {
      console.log('setup: database vuoto, carico i dati dimostrativi');
      const r = spawnSync(process.execPath, [path.join(__dirname, 'seed.js')], { stdio: 'inherit', env: process.env });
      if (r.status !== 0) throw new Error('caricamento dati dimostrativi non riuscito');
    } else {
      console.log(`setup: ${tenants} clienti presenti, nessun dato caricato`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error('setup: errore', e);
  process.exit(1);
});
