import type { ResourceDef } from '@veltris/shared';
import { Prisma } from '@veltris/db';
import { ctx, db } from './context';
import { AppError, invalid } from './errors';
import type { ResourceService } from './resource.service';

interface HookArgs {
  def: ResourceDef;
  svc: ResourceService;
}
export interface ResourceHooks {
  beforeSave?(a: HookArgs & { data: Record<string, any>; existing: any | null }): Promise<void>;
  afterSave?(a: HookArgs & { row: any; existing: any | null }): Promise<void>;
  beforeDelete?(a: HookArgs & { row: any }): Promise<void>;
  onApprove?(a: HookArgs & { row: any; existing: any }): Promise<void>;
}

const addMonths = (d: Date, n: number) => {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x;
};

/** Non si imputano nuovi costi, ricavi, ore o SAL su una commessa chiusa. */
async function assertProjectOpen(projectId: unknown, existing: any | null) {
  if (!projectId || (existing && existing.projectId === projectId)) return;
  const p = await db().project.findUnique({ where: { id: String(projectId) }, select: { status: true, code: true } });
  if (p?.status === 'chiusa') throw new AppError(`La commessa ${p.code} è chiusa: non è possibile imputarle nuovi movimenti.`);
}

function assertDateOrder(data: Record<string, any>, existing: any | null, from: string, to: string, label: string) {
  const a = data[from] !== undefined ? data[from] : existing?.[from];
  const b = data[to] !== undefined ? data[to] : existing?.[to];
  if (a && b && new Date(a) > new Date(b)) throw invalid(label);
}

/**
 * Regole di business specifiche per risorsa, eseguite nella stessa transazione della scrittura.
 * Qui vivono le integrazioni tra moduli (es. ore approvate → costo di manodopera in Finance).
 */
export const HOOKS: Record<string, ResourceHooks> = {
  projects: {
    async beforeSave({ data, existing }) {
      assertDateOrder(data, existing, 'startDate', 'endDate', 'La data di fine prevista non può precedere la data di inizio');
    },
  },
  sites: {
    async beforeSave({ data, existing }) {
      assertDateOrder(data, existing, 'openDate', 'closeDate', 'La data di chiusura non può precedere la data di apertura');
    },
  },
  tasks: {
    async beforeSave({ data, existing }) {
      assertDateOrder(data, existing, 'startDate', 'endDate', 'La data di fine non può precedere la data di inizio');
      if (data.status === 'completata') data.progress = 100;
    },
  },
  issues: {
    async beforeSave({ data, existing }) {
      if ((data.status === 'risolta' || data.status === 'chiusa') && !existing?.resolvedAt) data.resolvedAt = new Date();
    },
  },
  costs: {
    async beforeSave({ data, existing }) {
      await assertProjectOpen(data.projectId, existing);
    },
  },
  revenues: {
    async beforeSave({ data, existing }) {
      await assertProjectOpen(data.projectId, existing);
    },
  },
  workProgress: {
    async beforeSave({ data, existing }) {
      await assertProjectOpen(data.projectId, existing);
      assertDateOrder(data, existing, 'periodFrom', 'periodTo', 'Il periodo del SAL non è coerente');
    },
  },
  timesheets: {
    async beforeSave({ data, existing }) {
      await assertProjectOpen(data.projectId, existing);
    },
    /** Integrazione People → Finance: le ore approvate diventano costo di manodopera della commessa. */
    async onApprove({ row }) {
      const c = ctx();
      const contract = await db().contract.findFirst({
        where: { employeeId: row.employeeId, deletedAt: null, startDate: { lte: row.date }, OR: [{ endDate: null }, { endDate: { gte: row.date } }] },
        orderBy: { startDate: 'desc' },
      });
      const employee = await db().employee.findUniqueOrThrow({ where: { id: row.employeeId } });
      if (!contract?.hourlyCost) {
        throw new AppError(`Impossibile approvare: manca il costo orario nel contratto di ${employee.lastName} ${employee.firstName} valido al ${row.date.toISOString().slice(0, 10).split('-').reverse().join('/')}.`);
      }
      const category = await db().costCategory.findFirst({ where: { companyId: c.companyId, kind: 'manodopera', deletedAt: null }, orderBy: { code: 'asc' } });
      if (!category) throw new AppError('Configura in Finance una categoria di costo di tipo "Manodopera" prima di approvare le ore.');
      const project = await db().project.findUniqueOrThrow({ where: { id: row.projectId } });
      const amount = new Prisma.Decimal(row.hours).mul(contract.hourlyCost).toDecimalPlaces(2);
      await db().cost.create({
        data: {
          tenantId: c.tenantId, companyId: c.companyId, date: row.date, amount,
          description: `Ore ${employee.lastName} ${employee.firstName}: ${Number(row.hours)} h × ${Number(contract.hourlyCost).toFixed(2)} €/h`,
          origin: 'timesheet', projectId: row.projectId, subprojectId: row.subprojectId, categoryId: category.id,
          costCenterId: project.costCenterId, timesheetEntryId: row.id, createdById: c.user.id, updatedById: c.user.id,
        },
      });
    },
  },
  budgets: {
    /** Un solo budget approvato per commessa: approvare una revisione rende "superata" la precedente. */
    async onApprove({ row }) {
      await db().budget.updateMany({ where: { projectId: row.projectId, id: { not: row.id }, status: 'approvato', deletedAt: null }, data: { status: 'superato' } });
    },
    async beforeSave({ data, existing }) {
      if (data.versionNo != null && !existing) {
        const dup = await db().budget.findFirst({ where: { projectId: data.projectId, versionNo: data.versionNo, deletedAt: null } });
        if (dup) throw invalid(`Esiste già la versione ${data.versionNo} del budget per questa commessa`);
      }
    },
  },
  budgetLines: {
    async beforeSave({ data, existing }) {
      const budgetId = data.budgetId ?? existing?.budgetId;
      const b = await db().budget.findUnique({ where: { id: budgetId } });
      if (b && b.status !== 'bozza') throw new AppError('Il budget è approvato: per modificarlo crea una nuova revisione.');
      const type = data.type ?? existing?.type;
      if (type === 'costo' && data.revenueCategoryId) data.revenueCategoryId = null;
      if (type === 'ricavo' && data.costCategoryId) data.costCategoryId = null;
      const q = data.quantity ?? existing?.quantity;
      const p = data.unitPrice ?? existing?.unitPrice;
      if ((data.quantity !== undefined || data.unitPrice !== undefined) && q != null && p != null && data.amount === undefined) {
        data.amount = new Prisma.Decimal(q).mul(p).toDecimalPlaces(2);
      }
    },
    async beforeDelete({ row }) {
      const b = await db().budget.findUnique({ where: { id: row.budgetId } });
      if (b && b.status !== 'bozza') throw new AppError('Il budget è approvato: per modificarlo crea una nuova revisione.');
    },
  },
  contracts: {
    async beforeSave({ data, existing }) {
      assertDateOrder(data, existing, 'startDate', 'endDate', 'La scadenza del contratto non può precedere l’inizio');
    },
  },
  assignments: {
    async beforeSave({ data, existing }) {
      assertDateOrder(data, existing, 'startDate', 'endDate', 'La data di fine assegnazione non può precedere l’inizio');
    },
    /** Integrazione Safety → People: avviso se si assegna a un cantiere personale con formazione o idoneità scadute. */
    async afterSave({ row }) {
      const today = new Date();
      const [expiredTraining, fitness] = await Promise.all([
        db().trainingRecord.count({ where: { employeeId: row.employeeId, deletedAt: null, expiresAt: { lt: today } } }),
        db().medicalFitness.findFirst({ where: { employeeId: row.employeeId, deletedAt: null }, orderBy: { visitDate: 'desc' } }),
      ]);
      const problems: string[] = [];
      if (expiredTraining) problems.push(`${expiredTraining} attestati scaduti`);
      if (!fitness) problems.push('nessun giudizio di idoneità registrato');
      else if (fitness.judgement.startsWith('non_idoneo')) problems.push('giudizio di non idoneità');
      else if (fitness.nextVisitDate && fitness.nextVisitDate < today) problems.push('visita medica scaduta');
      if (problems.length) {
        const c = ctx();
        const emp = await db().employee.findUniqueOrThrow({ where: { id: row.employeeId } });
        const recipients = await db().membership.findMany({ where: { companyId: c.companyId, role: { permissions: { some: { permissionCode: 'safety.training.update' } } } }, select: { userId: true } });
        for (const r of recipients) {
          await db().notification.upsert({
            where: { userId_dedupKey: { userId: r.userId, dedupKey: `assign:${row.id}` } },
            update: {},
            create: { tenantId: c.tenantId, companyId: c.companyId, userId: r.userId, type: 'sicurezza', title: `Assegnazione da verificare: ${emp.lastName} ${emp.firstName}`, body: `Assegnato a cantiere con ${problems.join(', ')}.`, link: `/people/dipendenti/${emp.id}`, entityType: 'assignments', entityId: row.id, dedupKey: `assign:${row.id}` },
          });
        }
      }
    },
  },
  leaves: {
    async beforeSave({ data, existing }) {
      assertDateOrder(data, existing, 'fromDate', 'toDate', 'La data di fine non può precedere la data di inizio');
    },
  },
  trainingRecords: {
    /** Scadenza calcolata dalla validità del corso, se non indicata. */
    async beforeSave({ data, existing }) {
      if (data.expiresAt === undefined || data.expiresAt === null) {
        const courseId = data.courseId ?? existing?.courseId;
        const date = data.date ?? existing?.date;
        const course = courseId ? await db().trainingCourse.findUnique({ where: { id: courseId } }) : null;
        if (course?.validityYears && date && !existing?.expiresAt) data.expiresAt = addMonths(new Date(date), course.validityYears * 12);
      }
    },
  },
  ppeDeliveries: {
    async beforeSave({ data, existing }) {
      if (data.replaceBy === undefined || data.replaceBy === null) {
        const itemId = data.ppeItemId ?? existing?.ppeItemId;
        const date = data.deliveredAt ?? existing?.deliveredAt;
        const item = itemId ? await db().ppeItem.findUnique({ where: { id: itemId } }) : null;
        if (item?.replaceMonths && date && !existing?.replaceBy) data.replaceBy = addMonths(new Date(date), item.replaceMonths);
      }
    },
  },
  medicalFitness: {
    async beforeSave({ data, existing }) {
      assertDateOrder(data, existing, 'visitDate', 'nextVisitDate', 'La prossima visita non può precedere la visita');
    },
  },
  safetyRecords: {
    async beforeSave({ data, existing }) {
      if (data.status === 'chiusa' && !existing?.closedAt) data.closedAt = new Date();
    },
  },
};
