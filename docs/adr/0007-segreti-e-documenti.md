# ADR 0007: Gestione dei segreti e archivio documenti

**Stato:** accettata · 2026-12-01

## Segreti
Nessuna password o chiave è nel codice o nel file compose. In locale, al primo avvio il servizio `secrets` genera password casuali del database e chiave di cifratura dei documenti in un volume docker; i servizi le leggono da lì. In produzione si usano le variabili d'ambiente (`DATABASE_URL`, `APP_DATABASE_URL`, `STORAGE_ENCRYPTION_KEY`) fornite dal sistema di gestione dei segreti dell'hosting.

Unica eccezione documentata: la password dei soli **utenti dimostrativi** (`SEED_DEMO_PASSWORD`, predefinita `Veltris2026!`), che non va mai usata con dati reali.

## Documenti
- File salvati fuori dal database, cifrati AES-256-GCM quando è impostata la chiave; nel database nome, tipo, dimensione, hash SHA-256, versioni e collegamenti.
- Caricamento limitato a 25 MB e a estensioni ammesse, con controllo della firma del file.
- Ogni download è registrato nell'audit log.
- Lo storage locale è sostituibile con uno object storage S3 compatibile implementando la stessa interfaccia (`StorageService`): **non disponibile** nella versione attuale.
