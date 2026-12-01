# ADR 0004: Motore CRUD dichiarativo con regole di business in hook

**Stato:** accettata · 2026-12-01

## Decisione
Le 31 entità gestite (commesse, costi, dipendenti, DPI…) sono descritte in `RESOURCES` (`packages/shared`): campi, tipi, riferimenti, permessi, campo commessa/cantiere/dipendente per l'ambito dati, stati bloccanti, approvazione. Un unico servizio API (`/api/r/:risorsa`) gestisce elenco, ricerca, filtri, ordinamento, dettaglio, creazione, modifica, eliminazione logica, approvazione, esportazione e cronologia. Le regole specifiche stanno in `resource.hooks.ts` (es. l'approvazione delle ore genera il costo del personale; un budget approvato rende "superato" il precedente).

## Garanzie comuni
- validazione zod lato server con messaggi in italiano;
- concorrenza ottimistica: ogni modifica invia `version`, se il record è cambiato nel frattempo la modifica è rifiutata (nessuna sovrascrittura silenziosa);
- eliminazione logica bloccata se esistono record collegati;
- ogni scrittura registrata nell'audit log con stato prima/dopo.

## Conseguenze
Le pagine con logica propria (dashboard, analisi, scheda commessa, import) usano endpoint dedicati; tutto il resto è generato dalla definizione.
