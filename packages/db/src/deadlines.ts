import type { PrismaClient, Prisma } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

interface DeadlineCandidate {
  tenantId: string;
  companyId: string;
  module: string;
  type: string;
  title: string;
  dueDate: Date;
  sourceType: string;
  sourceId: string;
  link: string;
}

const name = (e: { lastName: string; firstName: string }) => `${e.lastName} ${e.firstName}`;

/**
 * Motore scadenze: raccoglie da tutti i moduli le date di scadenza e le materializza nella tabella `deadlines`.
 * Idempotente: può essere eseguito più volte (dal worker ogni ora, dall'API dopo una modifica, dal seed).
 * Le scadenze la cui origine non esiste più, o è stata superata, vengono chiuse automaticamente.
 */
export async function syncDeadlines(db: Tx, tenantId: string, companyId?: string): Promise<{ upserted: number; closed: number }> {
  const where = { tenantId, ...(companyId ? { companyId } : {}), deletedAt: null };
  const c: DeadlineCandidate[] = [];
  const base = (row: { tenantId: string; companyId: string }) => ({ tenantId: row.tenantId, companyId: row.companyId });

  // People: scadenza contratti a termine
  const contracts = await db.contract.findMany({ where: { ...where, endDate: { not: null }, employee: { status: 'attivo', deletedAt: null } }, include: { employee: true } });
  for (const r of contracts) {
    c.push({ ...base(r), module: 'people', type: 'contratto', title: `Scadenza contratto ${name(r.employee)}`, dueDate: r.endDate!, sourceType: 'contracts', sourceId: r.id, link: `/people/dipendenti/${r.employeeId}` });
  }

  // Safety: formazione — solo l'attestato più recente per dipendente e corso
  const trainings = await db.trainingRecord.findMany({
    where: { ...where, expiresAt: { not: null }, employee: { status: 'attivo', deletedAt: null } },
    include: { employee: true, course: true },
    orderBy: { date: 'desc' },
  });
  const seenTraining = new Set<string>();
  for (const r of trainings) {
    const k = `${r.employeeId}:${r.courseId}`;
    if (seenTraining.has(k)) continue;
    seenTraining.add(k);
    c.push({ ...base(r), module: 'safety', type: 'formazione', title: `${r.course.name}: ${name(r.employee)}`, dueDate: r.expiresAt!, sourceType: 'trainingRecords', sourceId: r.id, link: `/people/dipendenti/${r.employeeId}` });
  }

  // Safety: visite mediche — solo l'ultima visita per dipendente
  const visits = await db.medicalFitness.findMany({
    where: { ...where, nextVisitDate: { not: null }, employee: { status: 'attivo', deletedAt: null } },
    include: { employee: true },
    orderBy: { visitDate: 'desc' },
  });
  const seenVisit = new Set<string>();
  for (const r of visits) {
    if (seenVisit.has(r.employeeId)) continue;
    seenVisit.add(r.employeeId);
    c.push({ ...base(r), module: 'safety', type: 'visita_medica', title: `Visita medica periodica: ${name(r.employee)}`, dueDate: r.nextVisitDate!, sourceType: 'medicalFitness', sourceId: r.id, link: `/people/dipendenti/${r.employeeId}` });
  }

  // Safety: DPI da sostituire
  const ppe = await db.ppeDelivery.findMany({ where: { ...where, replaceBy: { not: null }, employee: { status: 'attivo', deletedAt: null } }, include: { employee: true, ppeItem: true } });
  for (const r of ppe) {
    c.push({ ...base(r), module: 'safety', type: 'dpi', title: `Sostituzione ${r.ppeItem.name}: ${name(r.employee)}`, dueDate: r.replaceBy!, sourceType: 'ppeDeliveries', sourceId: r.id, link: `/safety/dpi` });
  }

  // Safety: revisione documenti di sicurezza
  const sdocs = await db.safetyDocument.findMany({ where: { ...where, reviewDate: { not: null }, status: { in: ['valido', 'da_aggiornare', 'bozza'] } } });
  for (const r of sdocs) {
    c.push({ ...base(r), module: 'safety', type: 'documento_sicurezza', title: `Revisione ${r.type}: ${r.title}`, dueDate: r.reviewDate!, sourceType: 'safetyDocuments', sourceId: r.id, link: `/safety/documenti` });
  }

  // Safety: azioni correttive aperte
  const records = await db.safetyRecord.findMany({ where: { ...where, dueDate: { not: null }, status: { not: 'chiusa' } } });
  for (const r of records) {
    c.push({ ...base(r), module: 'safety', type: 'azione_correttiva', title: `Azione correttiva: ${r.title}`, dueDate: r.dueDate!, sourceType: 'safetyRecords', sourceId: r.id, link: `/safety/segnalazioni` });
  }

  // Fornitori: DURC e patente a crediti
  const suppliers = await db.supplier.findMany({ where: { ...where, OR: [{ durcExpiry: { not: null } }, { creditLicenseExpiry: { not: null } }] } });
  for (const r of suppliers) {
    if (r.durcExpiry) c.push({ ...base(r), module: 'safety', type: 'durc', title: `DURC in scadenza: ${r.name}`, dueDate: r.durcExpiry, sourceType: 'suppliers', sourceId: r.id, link: `/anagrafiche/fornitori` });
    if (r.creditLicenseExpiry) c.push({ ...base(r), module: 'safety', type: 'patente_crediti', title: `Verifica patente a crediti: ${r.name}`, dueDate: r.creditLicenseExpiry, sourceType: 'suppliers', sourceId: r.id, link: `/anagrafiche/fornitori` });
  }

  // Operations: attività in scadenza e problematiche aperte
  const tasks = await db.task.findMany({ where: { ...where, endDate: { not: null }, status: { in: ['da_fare', 'in_corso', 'bloccata'] }, project: { status: { in: ['aperta', 'sospesa'] } } }, include: { project: true } });
  for (const r of tasks) {
    c.push({ ...base(r), module: 'operations', type: 'attivita', title: `${r.project.code} · ${r.title}`, dueDate: r.endDate!, sourceType: 'tasks', sourceId: r.id, link: `/operations/commesse/${r.projectId}` });
  }
  const issues = await db.issue.findMany({ where: { ...where, dueDate: { not: null }, status: { in: ['aperta', 'in_lavorazione'] } }, include: { project: true } });
  for (const r of issues) {
    c.push({ ...base(r), module: 'operations', type: 'problematica', title: `${r.project.code} · ${r.title}`, dueDate: r.dueDate!, sourceType: 'issues', sourceId: r.id, link: `/operations/commesse/${r.projectId}` });
  }

  // Documenti con scadenza
  const docs = await db.document.findMany({ where: { ...where, expiresAt: { not: null } } });
  for (const r of docs) {
    c.push({ ...base(r), module: 'core', type: 'documento', title: `Documento in scadenza: ${r.name}`, dueDate: r.expiresAt!, sourceType: 'documents', sourceId: r.id, link: `/documenti` });
  }

  const keys = new Set<string>();
  for (const d of c) {
    keys.add(`${d.sourceType}:${d.sourceId}:${d.type}`);
    await db.deadline.upsert({
      where: { sourceType_sourceId_type: { sourceType: d.sourceType, sourceId: d.sourceId, type: d.type } },
      update: { title: d.title, dueDate: d.dueDate, link: d.link, module: d.module, status: 'open' },
      create: d,
    });
  }

  // Chiude le scadenze la cui origine non è più attiva
  const open = await db.deadline.findMany({ where: { tenantId, ...(companyId ? { companyId } : {}), status: 'open' }, select: { id: true, sourceType: true, sourceId: true, type: true } });
  const stale = open.filter((d) => !keys.has(`${d.sourceType}:${d.sourceId}:${d.type}`)).map((d) => d.id);
  if (stale.length) await db.deadline.updateMany({ where: { id: { in: stale } }, data: { status: 'done' } });
  return { upserted: c.length, closed: stale.length };
}
