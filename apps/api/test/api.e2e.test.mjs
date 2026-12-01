/**
 * Test di integrazione su un'istanza in esecuzione con i dati dimostrativi caricati.
 * Verificano i vincoli che non devono mai rompersi: autenticazione, CSRF, permessi per ruolo,
 * isolamento tra clienti (tenant), ambito "commesse assegnate", concorrenza ottimistica.
 *
 *   API_BASE=http://localhost:4000 pnpm --filter @veltris/api test:e2e
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = (process.env.API_BASE || 'http://localhost:4000') + '/api';
const PW = process.env.SEED_DEMO_PASSWORD || 'Veltris2026!';

async function login(email) {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-veltris-csrf': '1' }, body: JSON.stringify({ email, password: PW }) });
  assert.equal(r.status, 200, `login ${email}`);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const call = async (path, { method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(`${BASE}${path}`, { method, headers: { cookie, 'x-veltris-csrf': '1', ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
  };
  return call;
}

test('credenziali errate: 401 con messaggio generico', async () => {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-veltris-csrf': '1' }, body: JSON.stringify({ email: 'admin@demo.veltris.local', password: 'sbagliata' }) });
  assert.equal(r.status, 401);
});

test('senza sessione le API rispondono 401', async () => {
  const r = await fetch(`${BASE}/r/projects`);
  assert.equal(r.status, 401);
});

test('le modifiche senza intestazione anti-CSRF vengono rifiutate', async () => {
  const admin = await login('admin@demo.veltris.local');
  const r = await admin('/r/customers', { method: 'POST', body: { name: 'Test CSRF' }, headers: { 'x-veltris-csrf': '' } });
  assert.equal(r.status, 403);
});

test('isolamento tra clienti: un altro tenant non vede né apre le commesse della demo', async () => {
  const admin = await login('admin@demo.veltris.local');
  const other = await login('admin@altraimpresa.veltris.local');
  const mine = await admin('/r/projects?pageSize=100');
  assert.ok(mine.body.total > 0);
  const theirs = await other('/r/projects?pageSize=100');
  const ids = new Set(theirs.body.items.map((p) => p.id));
  for (const p of mine.body.items) assert.ok(!ids.has(p.id), 'commessa visibile da un altro tenant');
  const direct = await other(`/r/projects/${mine.body.items[0].id}`);
  assert.equal(direct.status, 404);
  const search = await other(`/search?q=${encodeURIComponent(mine.body.items[0].code)}`);
  assert.ok(!JSON.stringify(search.body).includes(mine.body.items[0].id));
});

test("l'azienda selezionata deve essere tra quelle dell'utente", async () => {
  const admin = await login('admin@demo.veltris.local');
  const other = await login('admin@altraimpresa.veltris.local');
  const otherCompany = (await other('/auth/me')).body.company.id;
  const r = await admin('/r/projects', { headers: { 'x-company-id': otherCompany } });
  assert.equal(r.status, 403);
});

test('permessi per ruolo: il dipendente non accede ai dati economici', async () => {
  const emp = await login('dipendente@demo.veltris.local');
  assert.equal((await emp('/r/costs')).status, 403);
  assert.equal((await emp('/finance/analysis')).status, 403);
  assert.equal((await emp('/admin/users')).status, 403);
  const me = (await emp('/auth/me')).body;
  assert.ok(!me.permissions.some((p) => p.startsWith('finance.')));
});

test('il controller vede la finanza ma non può gestire utenti', async () => {
  const c = await login('controller@demo.veltris.local');
  assert.equal((await c('/finance/analysis')).status, 200);
  assert.equal((await c('/admin/users', { method: 'POST', body: { email: 'x@y.it', firstName: 'X', lastName: 'Y', roleId: '00000000-0000-0000-0000-000000000000' } })).status, 403);
});

test('ambito "commesse assegnate": il responsabile di cantiere vede un sottoinsieme', async () => {
  const admin = await login('admin@demo.veltris.local');
  const site = await login('cantiere@demo.veltris.local');
  const all = (await admin('/r/projects?pageSize=100')).body.total;
  const mine = (await site('/r/projects?pageSize=100')).body.total;
  assert.ok(mine > 0 && mine < all, `assegnate ${mine} su ${all}`);
});

test('i dati riservati (costo orario) sono nascosti a chi non ha il permesso', async () => {
  const tech = await login('tecnico@demo.veltris.local');
  const r = await tech('/r/contracts?pageSize=5');
  if (r.status === 200) for (const c of r.body.items) assert.equal(c.hourlyCost, undefined);
  else assert.equal(r.status, 403);
});

test('concorrenza ottimistica: una modifica su versione superata viene rifiutata', async () => {
  const admin = await login('admin@demo.veltris.local');
  const created = await admin('/r/customers', { method: 'POST', body: { name: `Cliente test ${Date.now()}`, kind: 'privato' } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  const v = created.body.version;
  assert.equal((await admin(`/r/customers/${id}`, { method: 'PATCH', body: { phone: '0101', version: v } })).status, 200);
  assert.equal((await admin(`/r/customers/${id}`, { method: 'PATCH', body: { phone: '0202', version: v } })).status, 409);
  const hist = await admin(`/r/customers/${id}/history`);
  assert.ok(hist.body.length >= 2, 'creazione e modifica registrate nel log');
  assert.equal((await admin(`/r/customers/${id}`, { method: 'DELETE' })).status, 200);
});

test('validazione lato server con messaggi in italiano', async () => {
  const admin = await login('admin@demo.veltris.local');
  const r = await admin('/r/costs', { method: 'POST', body: { amount: 'abc' } });
  assert.equal(r.status, 422);
  assert.ok(Array.isArray(r.body.details) && r.body.details.length > 0);
});
