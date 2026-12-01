# ADR 0006: Processi pianificati senza coda di messaggi

**Stato:** accettata · 2026-12-01 · sostituisce l'ipotesi Redis/BullMQ del documento di progettazione

## Decisione
Il worker è un processo Node che ogni ora ricalcola lo scadenzario e genera le notifiche (60, 30, 7 giorni, giorno stesso, scadute). Un advisory lock di PostgreSQL evita esecuzioni doppie con più istanze; le notifiche sono deduplicate da un vincolo univoco `(utente, chiave)`.

## Motivazioni
Con i carichi attuali una coda non aggiunge valore e aggiunge un servizio da gestire. Lo scadenzario è comunque aggiornato anche in tempo reale dall'API a ogni modifica dei dati di origine.

## Quando rivederla
Invio email/PEC, elaborazioni pesanti (import molto grandi, OCR documenti) o integrazioni esterne: allora si introduce una coda (la tabella `outbox_events` è già predisposta).
