/**
 * Processi pianificati di VELTRIS.
 * - ogni ora: ricalcolo dello scadenzario per tutte le aziende di tutti i tenant;
 * - notifiche in-app per le scadenze a 60, 30, 7 giorni, nel giorno stesso e quando superate,
 *   destinate agli utenti che hanno i permessi del modulo e, per le scadenze personali, al dipendente interessato.
 * Un advisory lock di PostgreSQL garantisce che, con più istanze del worker, il ciclo giri una sola volta.
 */
import { PrismaClient, syncDeadlines } from '@veltris/db';

const prisma = new PrismaClient();
const INTERVAL_MS = Math.max(Number(process.env.WORKER_INTERVAL_MINUTES) || 60, 1) * 60_000;
const LOCK_KEY = 4_206_190_001;
const THRESHOLDS = [60, 30, 7, 0];

const MODULE_PERMS: Record<string, string[]> = {
  people: ['people.contract.view'],
  safety: ['safety.training.view', 'safety.fitness.view', 'safety.ppe.view', 'safety.document.view', 'safety.record.view'],
  operations: ['operations.task.view', 'operations.issue.view'],
  core: ['core.document.view'],
};

const log = (msg: string, extra?: Record<string, unknown>) => console.log(JSON.stringify({ t: new Date().toISOString(), service: 'veltris-worker', msg, ...extra }));
const today = () => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');

function bucket(daysLeft: number): string | null {
  if (daysLeft < 0) return 'scaduta';
  for (const t of [...THRESHOLDS].reverse()) if (daysLeft <= t) return t === 0 ? 'oggi' : `${t}g`;
  return null;
}

async function notifyCompany(tenantId: string, companyId: string) {
  const deadlines = await prisma.deadline.findMany({ where: { companyId, status: 'open', dueDate: { lte: new Date(Date.now() + 60 * 86400000) } } });
  if (!deadlines.length) return 0;
  const memberships = await prisma.membership.findMany({
    where: { companyId, user: { status: 'active', deletedAt: null } },
    include: { role: { include: { permissions: true } }, user: { select: { id: true, employee: { select: { id: true } } } } },
  });
  const t0 = today().getTime();
  const rows: { tenantId: string; companyId: string; userId: string; type: string; title: string; body: string; link: string | null; entityType: string; entityId: string; dedupKey: string }[] = [];
  for (const d of deadlines) {
    const days = Math.round((d.dueDate.getTime() - t0) / 86400000);
    const b = bucket(days);
    if (!b) continue;
    const when = days < 0 ? `scaduta da ${-days} giorni` : days === 0 ? 'scade oggi' : `scade tra ${days} giorni (${d.dueDate.toISOString().slice(0, 10).split('-').reverse().join('/')})`;
    for (const m of memberships) {
      const perms = new Set(m.role.permissions.map((p) => p.permissionCode));
      const byRole = (MODULE_PERMS[d.module] ?? []).some((p) => perms.has(p));
      const own = !!(m.user.employee && d.link?.includes(m.user.employee.id));
      if (!byRole && !own) continue;
      rows.push({ tenantId, companyId, userId: m.user.id, type: 'deadline', title: d.title, body: when, link: d.link, entityType: d.sourceType, entityId: d.sourceId, dedupKey: `deadline:${d.id}:${b}` });
    }
  }
  if (!rows.length) return 0;
  const res = await prisma.notification.createMany({ data: rows, skipDuplicates: true });
  return res.count;
}

async function cycle() {
  const started = Date.now();
  const [{ locked }] = await prisma.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_lock(${LOCK_KEY}::bigint) AS locked`;
  if (!locked) return log('ciclo saltato: già in esecuzione su un’altra istanza');
  try {
    const companies = await prisma.company.findMany({ where: { deletedAt: null, tenant: { status: 'active' } }, select: { id: true, tenantId: true, name: true } });
    let created = 0;
    for (const c of companies) {
      try {
        await syncDeadlines(prisma as any, c.tenantId, c.id);
        created += await notifyCompany(c.tenantId, c.id);
      } catch (e) {
        log('errore azienda', { companyId: c.id, error: (e as Error).message });
      }
    }
    log('ciclo completato', { companies: companies.length, notifications: created, ms: Date.now() - started });
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(${LOCK_KEY}::bigint)`;
  }
}

let timer: NodeJS.Timeout | undefined;
async function main() {
  log('avvio', { intervalMinutes: INTERVAL_MS / 60000 });
  const run = () => cycle().catch((e) => log('errore ciclo', { error: (e as Error).message }));
  await run();
  if (process.argv.includes('--once')) return shutdown();
  timer = setInterval(run, INTERVAL_MS);
}
async function shutdown() {
  if (timer) clearInterval(timer);
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
main();
