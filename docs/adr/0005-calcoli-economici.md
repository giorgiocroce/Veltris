# ADR 0005: Calcoli economici e KPI

**Stato:** accettata · 2026-12-01

## Decisione
- Importi `numeric(18,2)` nel database; tutte le somme e le formule lavorano in centesimi interi (`packages/shared/src/kpi.ts`) per evitare errori di arrotondamento.
- Formule uniche e documentate (`KPI_DEFINITIONS`), visibili all'utente nella pagina di analisi.
- Percentuali non calcolabili (ricavi pari a zero) mostrate come "n.d.", mai come 0%.
- Avanzamento commessa = percentuale dell'ultimo SAL approvato. Scostamento costi = consuntivo − budget maturato, dove budget maturato = costi a budget × avanzamento: confronto omogeneo anche a commessa in corso.
- Il budget corrente è l'ultima versione approvata; la versione 0 è il budget iniziale.
