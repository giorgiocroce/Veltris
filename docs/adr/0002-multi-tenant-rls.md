# ADR 0002: Isolamento dei clienti con Row Level Security di PostgreSQL

**Stato:** accettata · 2026-12-01 · **irreversibile in pratica** (cambia il modello dati di ogni tabella)

## Decisione
Database unico, schema unico. Ogni tabella di dominio ha `tenantId` (cliente) e, dove serve, `companyId` (azienda del gruppo). L'isolamento è applicato due volte:
1. **nel database**: politica RLS `"tenantId" = app_tenant_id()` su tutte le tabelle; l'API si connette con l'utente `veltris_app`, membro del ruolo `veltris_rls` soggetto alle politiche, e imposta `app.tenant_id` all'inizio di ogni richiesta, dentro una transazione;
2. **nell'applicazione**: ogni query filtra per `companyId` dell'azienda selezionata e per l'ambito dati del ruolo.

Solo autenticazione, sessioni e console di piattaforma usano la connessione proprietaria (che ignora RLS).

## Motivazioni
Un errore di programmazione (un filtro dimenticato) non può esporre dati di un altro cliente: il database restituisce zero righe.

## Alternative scartate
- Un database per cliente: isolamento massimo ma costi operativi e migrazioni moltiplicate; valutabile per clienti enterprise in futuro.
- Solo filtri applicativi: un singolo bug espone dati altrui.

## Conseguenze
- Ogni nuova tabella deve ricevere politica e permessi nella migrazione (vedi `migrations/*_rls`).
- Il log di audit è in sola aggiunta: all'utente applicativo sono revocati `UPDATE` e `DELETE`.
