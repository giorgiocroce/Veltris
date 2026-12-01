# ADR 0001: Stack tecnologico e monorepo

**Stato:** accettata · 2026-12-01

## Decisione
Un unico repository pnpm con:
- `apps/web`: Next.js 15 (React 19, TypeScript, Tailwind 4), sola interfaccia, nessun accesso diretto al database;
- `apps/api`: NestJS 11, unico punto di accesso ai dati;
- `apps/worker`: processi pianificati (scadenze, notifiche);
- `packages/db`: schema Prisma 6, migrazioni, provisioning, dati dimostrativi;
- `packages/shared`: catalogo permessi, definizione delle risorse, formule KPI, validazione, formattazione.

## Motivazioni
Le regole di business (permessi, campi, validazione, formule) sono scritte una volta in `shared` e usate sia dall'API sia dall'interfaccia: il frontend non può divergere dal backend.

## Conseguenze
Aggiungere un'entità gestita significa aggiungere un modello Prisma e una voce in `packages/shared/src/resources.ts`; tabelle, form, filtri, esportazioni e controlli di accesso ne derivano automaticamente.
