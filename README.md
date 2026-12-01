# VELTRIS

**One platform. Total control.**

Gestionale modulare multi-azienda e multi-utente per imprese di costruzione: commesse e cantieri, costi e marginalità, sicurezza, personale e cruscotti direzionali in un unico sistema.

---

## Avvio rapido (sul tuo computer)

Serve solo **Docker Desktop** ([download](https://www.docker.com/products/docker-desktop/)), avviato.

```bash
git clone https://github.com/giorgiocroce/Veltris.git
cd Veltris
docker compose up --build
```

Il primo avvio richiede alcuni minuti (scarica le dipendenze e compila). Quando nel terminale compare `Ready`, apri:

### 👉 http://localhost:3000

Al primo avvio vengono generate in automatico le password del database e la chiave di cifratura dei documenti, create le tabelle e caricati i dati dimostrativi. Gli avvii successivi sono rapidi e **non toccano i dati**.

| Operazione | Comando |
|---|---|
| Fermare | `Ctrl+C` nel terminale, oppure `docker compose down` |
| Riavviare | `docker compose up` |
| Ripartire da zero (**cancella tutti i dati**) | `docker compose down -v` e poi `docker compose up --build` |
| Avviare senza dati dimostrativi | `SEED_DEMO=false docker compose up --build` (su database vuoto) |

### Anteprima online senza installare nulla

Il repository contiene un `render.yaml`: su [Render](https://render.com) → **New → Blueprint** → seleziona questo repository → **Apply**. Viene creato un unico servizio gratuito (`Dockerfile.demo`) con database interno e dati dimostrativi. È solo un'anteprima: il servizio si sospende dopo 15 minuti di inattività (la riapertura richiede circa un minuto) e a ogni riavvio i dati tornano quelli dimostrativi.

### Utenti dimostrativi

Password per tutti: `Veltris2026!` (solo per la demo: non usarla con dati reali).

| Email | Ruolo | Cosa vede |
|---|---|---|
| `admin@demo.veltris.local` | Company Admin | tutto, comprese impostazioni, utenti, ruoli e audit |
| `direzione@demo.veltris.local` | Direzione | cruscotti, economia, report |
| `controller@demo.veltris.local` | Controller | Finance completo, budget, import, report |
| `tecnico@demo.veltris.local` | Responsabile tecnico | commesse, cantieri, attività, SAL |
| `sicurezza@demo.veltris.local` | Responsabile sicurezza | Safety completo |
| `hr@demo.veltris.local` | HR Manager | People completo, dati riservati |
| `cantiere@demo.veltris.local` | Responsabile di cantiere | solo le commesse assegnate |
| `dipendente@demo.veltris.local` | Dipendente | la propria scheda, ferie, ore, attività |
| `superadmin@veltris.local` | Super Admin piattaforma | console clienti (tenant) |
| `admin@altraimpresa.veltris.local` | Admin di un altro cliente | serve a verificare che i dati della demo non siano visibili |

Il gruppo dimostrativo "Gruppo Demo Costruzioni" ha due aziende (Demo Costruzioni S.r.l. e Demo Impianti S.r.l.): si cambia azienda dal selettore in alto.

---

## Cosa contiene

**Piattaforma**
- Multi-cliente con isolamento a livello di database (Row Level Security), più aziende per cliente, utenti con ruoli diversi per azienda.
- All'accesso si sceglie l'ufficio in cui lavorare (Ufficio tecnico, Amministrativo, Sicurezza, Personale): menu e dashboard mostrano solo quell'ufficio. Gli uffici accessibili sono abilitati per ruolo in **Impostazioni → Ruoli e permessi**; chi ha un solo ufficio entra direttamente.
- 8 ruoli standard personalizzabili, ruoli su misura, matrice permessi per modulo, funzionalità e azione; visibilità "tutte le commesse" o "solo assegnate"; dati riservati (costo orario) protetti da permesso dedicato.
- Accesso con password e verifica in due passaggi (TOTP), blocco dopo tentativi errati, cambio password obbligatorio al primo accesso.
- Audit log non modificabile con stato prima/dopo di ogni modifica, consultabile ed esportabile.
- Ricerca globale, notifiche in-app, scadenzario automatico, archivio documenti cifrato con versioni e collegamenti.
- Ogni elenco: ricerca, filtri, ordinamento, paginazione, esportazione Excel/CSV/PDF, cronologia delle modifiche.

**Operations**: commesse con scheda completa (economia, budget e consuntivo per categoria, avanzamento, cantieri, SAL, documenti), sottocommesse, cantieri, attività, pianificazione (Gantt), SAL con approvazione, problematiche, fornitori di commessa.

**Finance**: costi e ricavi, categorie, previsione a finire per commessa (costo a finire e margine previsto), flussi di cassa (crediti e debiti scaduti, incassi e pagamenti attesi dalle scadenze), budget per versioni con approvazione, analisi economica con filtri (periodo, commessa, cliente, fornitore, categoria, centro di costo), report PDF/Excel, importazione guidata da Excel/CSV con mappatura colonne, verifica errori, rilevamento duplicati e annullamento.

**Safety**: cruscotto (indici di frequenza e gravità, scadenze, conformità del personale nei cantieri), documenti di sicurezza, formazione con scadenze calcolate, idoneità sanitarie (solo giudizio, nessun dato clinico), DPI, non conformità e incidenti.

**People**: dipendenti con scheda individuale, contratti, assegnazioni a cantiere (con avviso se formazione o idoneità non sono in regola), presenze, ore su commessa (l'approvazione genera il costo del personale), ferie e permessi con approvazione.

**Intelligence**: dashboard personale configurabile per ruolo, cruscotto direzionale con confronto sul periodo precedente, generatore di report (misura × dimensione × filtri) esportabile.

### Non ancora disponibile

Indicato chiaramente anche nell'interfaccia dove pertinente:
- Single Sign-On (SAML/OIDC) e obbligo di 2FA per ruolo
- invio notifiche via email/PEC
- fatturazione elettronica e integrazioni con gestionali contabili
- archivio documenti su object storage (S3) e firma digitale
- interfaccia in inglese (l'architettura è pronta: basta aggiungere `apps/web/messages/en.json`)
- modifica del Gantt con trascinamento
- app mobile dedicata

---

## Sviluppo

Requisiti: Node.js 22, pnpm 10, PostgreSQL 16.

```bash
pnpm install
cp .env.example .env        # e compila i valori
pnpm build
pnpm db:migrate
psql "$DATABASE_URL" -c "GRANT veltris_rls TO veltris_app"
pnpm db:seed                # solo su database vuoto; per ricaricare la demo: node packages/db/dist/seed.js --reset
node apps/api/dist/main.js  # API su :4000
pnpm --filter @veltris/web dev   # interfaccia su :3000
node apps/worker/dist/main.js    # processi pianificati
```

### Test

```bash
pnpm test                                   # calcoli KPI (unit test)
API_BASE=http://localhost:4000 pnpm --filter @veltris/api test:e2e   # sicurezza, permessi, isolamento (API avviata con i dati demo)
```

### Struttura

```
apps/web       Next.js: interfaccia
apps/api       NestJS: API, permessi, regole di business, esportazioni
apps/worker    scadenzario e notifiche pianificate
packages/db    schema Prisma, migrazioni (incluse le politiche RLS), provisioning, dati demo
packages/shared  permessi, definizione delle risorse, KPI, validazione
infra          script di avvio per Docker
docs/adr       decisioni architetturali
```

### Decisioni architetturali

1. [Stack e monorepo](docs/adr/0001-stack-e-monorepo.md)
2. [Isolamento dei clienti con Row Level Security](docs/adr/0002-multi-tenant-rls.md)
3. [Sessioni, MFA, CSRF](docs/adr/0003-sessioni-e-autenticazione.md)
4. [Motore CRUD dichiarativo](docs/adr/0004-motore-risorse-dichiarativo.md)
5. [Calcoli economici e KPI](docs/adr/0005-calcoli-economici.md)
6. [Processi pianificati](docs/adr/0006-worker-e-pianificazione.md)
7. [Segreti e documenti](docs/adr/0007-segreti-e-documenti.md)
