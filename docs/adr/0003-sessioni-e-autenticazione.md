# ADR 0003: Sessioni lato server, MFA, protezione CSRF

**Stato:** accettata · 2026-12-01

## Decisione
- Sessione in cookie `httpOnly`, `SameSite=Lax`, `Secure` in produzione; nel database solo l'hash SHA-256 del token.
- Scadenza assoluta 12 ore, per inattività 2 ore; revoca immediata (logout, disattivazione utente, cambio password chiude le altre sessioni).
- Password con bcrypt (costo 12), politica minima 10 caratteri con maiuscole, minuscole e numeri; blocco 15 minuti dopo 5 tentativi errati.
- MFA TOTP attivabile da ogni utente nel proprio profilo (obbligo per ruolo: non disponibile nella versione attuale).
- Le richieste che modificano dati richiedono l'intestazione `x-veltris-csrf`, che un sito terzo non può inviare senza CORS.

## Motivazioni
Token JWT nel browser non sono revocabili e sono esposti a XSS; le sessioni lato server sì.

## Integrazioni future
SSO (SAML/OIDC) si aggiunge come ulteriore metodo di login che crea la stessa sessione: **non disponibile** nella versione attuale.
