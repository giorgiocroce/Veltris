import { Injectable } from '@nestjs/common';
import { Prisma } from '@veltris/db';
import { economicKpis, forecastAtCompletion, marginPct, variance, productionToInvoice, sumAmounts, fromCents, toCents } from '@veltris/shared';
import { ctx, db } from '../core/context';
import { ResourceService } from '../core/resource.service';
import { toDate } from '../core/serialize';

export interface EconFilters {
  from?: string;
  to?: string;
  projectId?: string;
  subprojectId?: string;
  categoryId?: string;
  supplierId?: string;
  customerId?: string;
  costCenterId?: string;
}

export function parseFilters(q: Record<string, string | undefined>): EconFilters {
  const pick = (k: string) => (q[k] && q[k] !== '' ? String(q[k]) : undefined);
  const date = (k: string) => (pick(k) && /^\d{4}-\d{2}-\d{2}$/.test(pick(k)!) ? pick(k) : undefined);
  return { from: date('from'), to: date('to'), projectId: pick('projectId'), subprojectId: pick('subprojectId'), categoryId: pick('categoryId'), supplierId: pick('supplierId'), customerId: pick('customerId'), costCenterId: pick('costCenterId') };
}

const n = (v: unknown) => (v == null ? 0 : Number(v));

/**
 * Motore di analisi economica. Tutte le cifre di Finance, Operations e Intelligence passano da qui
 * e dalle formule del catalogo KPI, così dashboard, report ed export coincidono sempre.
 */
@Injectable()
export class AnalyticsService {
  constructor(private resources: ResourceService) {}

  /** Commesse visibili (null = tutte). */
  async projectScope(): Promise<string[] | null> {
    return ctx().dataScope === 'assigned' ? this.resources.assignedProjectIds() : null;
  }

  async categoryIds(categoryId?: string) {
    if (!categoryId) return undefined;
    const children = await db().costCategory.findMany({ where: { parentId: categoryId, deletedAt: null }, select: { id: true } });
    return [categoryId, ...children.map((c) => c.id)];
  }

  async costWhere(f: EconFilters): Promise<Prisma.CostWhereInput> {
    const scope = await this.projectScope();
    const and: Prisma.CostWhereInput[] = [{ companyId: ctx().companyId, deletedAt: null }];
    if (f.from) and.push({ date: { gte: toDate(f.from) } });
    if (f.to) and.push({ date: { lte: toDate(f.to) } });
    if (scope) and.push({ projectId: { in: scope } });
    if (f.projectId) and.push({ projectId: f.projectId });
    if (f.subprojectId) and.push({ subprojectId: f.subprojectId });
    const cats = await this.categoryIds(f.categoryId);
    if (cats) and.push({ categoryId: { in: cats } });
    if (f.supplierId) and.push({ supplierId: f.supplierId });
    if (f.costCenterId) and.push({ costCenterId: f.costCenterId });
    return { AND: and };
  }

  async revenueWhere(f: EconFilters): Promise<Prisma.RevenueWhereInput> {
    const scope = await this.projectScope();
    const and: Prisma.RevenueWhereInput[] = [{ companyId: ctx().companyId, deletedAt: null }];
    if (f.from) and.push({ date: { gte: toDate(f.from) } });
    if (f.to) and.push({ date: { lte: toDate(f.to) } });
    if (scope) and.push({ projectId: { in: scope } });
    if (f.projectId) and.push({ projectId: f.projectId });
    if (f.subprojectId) and.push({ subprojectId: f.subprojectId });
    if (f.customerId) and.push({ customerId: f.customerId });
    // fornitore, categoria di costo e centro di costo riguardano solo i costi
    if (f.supplierId || f.categoryId || f.costCenterId) and.push({ id: '00000000-0000-0000-0000-000000000000' });
    return { AND: and };
  }

  async salWhere(f: EconFilters): Promise<Prisma.WorkProgressWhereInput> {
    const scope = await this.projectScope();
    const and: Prisma.WorkProgressWhereInput[] = [{ companyId: ctx().companyId, deletedAt: null, status: 'approvato' }];
    if (f.from) and.push({ date: { gte: toDate(f.from) } });
    if (f.to) and.push({ date: { lte: toDate(f.to) } });
    if (scope) and.push({ projectId: { in: scope } });
    if (f.projectId) and.push({ projectId: f.projectId });
    if (f.subprojectId) and.push({ subprojectId: f.subprojectId });
    if (f.customerId) and.push({ project: { customerId: f.customerId } });
    return { AND: and };
  }

  async totals(f: EconFilters) {
    const [c, r, ri, sal] = await Promise.all([
      db().cost.aggregate({ where: await this.costWhere(f), _sum: { amount: true }, _count: true }),
      db().revenue.aggregate({ where: await this.revenueWhere(f), _sum: { amount: true }, _count: true }),
      db().revenue.aggregate({ where: { AND: [await this.revenueWhere(f), { invoiced: true }] }, _sum: { amount: true } }),
      db().workProgress.aggregate({ where: await this.salWhere(f), _sum: { amount: true } }),
    ]);
    const revenues = n(r._sum.amount);
    const costs = n(c._sum.amount);
    const production = n(sal._sum.amount);
    const invoiced = n(ri._sum.amount);
    return {
      ...economicKpis(revenues, costs),
      production,
      invoiced,
      toInvoice: productionToInvoice(production, invoiced),
      costCount: c._count,
      revenueCount: r._count,
    };
  }

  private sqlFilters(f: EconFilters, scope: string[] | null, table: 'costs' | 'revenues') {
    const parts: Prisma.Sql[] = [Prisma.sql`"companyId" = ${ctx().companyId}::uuid`, Prisma.sql`"deletedAt" IS NULL`];
    if (f.from) parts.push(Prisma.sql`date >= ${toDate(f.from)}`);
    if (f.to) parts.push(Prisma.sql`date <= ${toDate(f.to)}`);
    if (scope) parts.push(scope.length ? Prisma.sql`"projectId" IN (${Prisma.join(scope.map((s) => Prisma.sql`${s}::uuid`))})` : Prisma.sql`false`);
    if (f.projectId) parts.push(Prisma.sql`"projectId" = ${f.projectId}::uuid`);
    if (f.subprojectId) parts.push(Prisma.sql`"subprojectId" = ${f.subprojectId}::uuid`);
    if (table === 'costs') {
      if (f.categoryId) parts.push(Prisma.sql`("categoryId" = ${f.categoryId}::uuid OR "categoryId" IN (SELECT id FROM cost_categories WHERE "parentId" = ${f.categoryId}::uuid))`);
      if (f.supplierId) parts.push(Prisma.sql`"supplierId" = ${f.supplierId}::uuid`);
      if (f.costCenterId) parts.push(Prisma.sql`"costCenterId" = ${f.costCenterId}::uuid`);
    } else {
      if (f.customerId) parts.push(Prisma.sql`"customerId" = ${f.customerId}::uuid`);
      if (f.supplierId || f.categoryId || f.costCenterId) parts.push(Prisma.sql`false`);
    }
    return Prisma.join(parts, ' AND ');
  }

  /** Andamento mensile di ricavi, costi e margine. */
  async monthly(f: EconFilters) {
    const scope = await this.projectScope();
    const [costs, revs] = await Promise.all([
      db().$queryRaw<{ m: string; v: Prisma.Decimal }[]>`SELECT to_char(date_trunc('month', date), 'YYYY-MM') AS m, SUM(amount) AS v FROM costs WHERE ${this.sqlFilters(f, scope, 'costs')} GROUP BY 1 ORDER BY 1`,
      db().$queryRaw<{ m: string; v: Prisma.Decimal }[]>`SELECT to_char(date_trunc('month', date), 'YYYY-MM') AS m, SUM(amount) AS v FROM revenues WHERE ${this.sqlFilters(f, scope, 'revenues')} GROUP BY 1 ORDER BY 1`,
    ]);
    const months = new Set<string>([...costs.map((x) => x.m), ...revs.map((x) => x.m)]);
    // riempi i mesi vuoti nell'intervallo
    const sorted = [...months].sort();
    if (sorted.length) {
      const start = f.from ? f.from.slice(0, 7) : sorted[0];
      const end = f.to ? f.to.slice(0, 7) : sorted[sorted.length - 1];
      let [y, mo] = start.split('-').map(Number);
      const [ey, em] = end.split('-').map(Number);
      while (y < ey || (y === ey && mo <= em)) {
        months.add(`${y}-${String(mo).padStart(2, '0')}`);
        mo++;
        if (mo > 12) {
          mo = 1;
          y++;
        }
      }
    }
    const cm = new Map(costs.map((x) => [x.m, n(x.v)]));
    const rm = new Map(revs.map((x) => [x.m, n(x.v)]));
    let cumR = 0;
    let cumC = 0;
    return [...months].sort().map((m) => {
      const revenues = rm.get(m) ?? 0;
      const costsV = cm.get(m) ?? 0;
      cumR = sumAmounts([cumR, revenues]);
      cumC = sumAmounts([cumC, costsV]);
      return { month: m, revenues, costs: costsV, margin: fromCents(toCents(revenues) - toCents(costsV)), cumulativeMargin: fromCents(toCents(cumR) - toCents(cumC)) };
    });
  }

  /** Budget corrente (ultima versione approvata, altrimenti l'iniziale) per commessa. */
  async currentBudgets(projectIds: string[]) {
    const budgets = await db().budget.findMany({
      where: { projectId: { in: projectIds }, deletedAt: null, status: { in: ['approvato', 'bozza'] } },
      include: { lines: { where: { deletedAt: null } } },
      orderBy: { versionNo: 'desc' },
    });
    const out = new Map<string, { current: typeof budgets[number] | null; initial: typeof budgets[number] | null }>();
    for (const id of projectIds) {
      const list = budgets.filter((b) => b.projectId === id);
      const approved = list.find((b) => b.status === 'approvato') ?? null;
      const initial = list.find((b) => b.versionNo === 0) ?? null;
      out.set(id, { current: approved ?? initial, initial });
    }
    return out;
  }

  static budgetTotals(b: { lines: { type: string; amount: Prisma.Decimal }[] } | null) {
    if (!b) return { revenues: 0, costs: 0, margin: 0, marginPct: null as number | null };
    const revenues = sumAmounts(b.lines.filter((l) => l.type === 'ricavo').map((l) => l.amount.toString()));
    const costs = sumAmounts(b.lines.filter((l) => l.type === 'costo').map((l) => l.amount.toString()));
    return { revenues, costs, margin: fromCents(toCents(revenues) - toCents(costs)), marginPct: marginPct(revenues, costs) };
  }

  /**
   * Flussi di cassa: incassi e pagamenti effettivi degli ultimi mesi e attesi nei prossimi, dalle scadenze dei
   * documenti; crediti e debiti scaduti. Non è un saldo di banca (manca il saldo iniziale): è il flusso netto.
   */
  async cashflow(projectId?: string, ahead = 6, back = 6) {
    const cw = await this.costWhere({ projectId });
    const rw = await this.revenueWhere({ projectId });
    const today = new Date(new Date().toISOString().slice(0, 10));
    const monthKey = (d: Date) => d.toISOString().slice(0, 7);
    const shift = (k: number) => {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + k, 1));
      return monthKey(d);
    };
    const firstPast = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1));
    const [openCosts, openRevs, paid, collected] = await Promise.all([
      db().cost.findMany({ where: { AND: [cw, { dueDate: { not: null }, paidAt: null }] }, select: { id: true, description: true, amount: true, dueDate: true, documentNumber: true, supplier: { select: { name: true } }, project: { select: { id: true, code: true } } }, orderBy: { dueDate: 'asc' } }),
      db().revenue.findMany({ where: { AND: [rw, { dueDate: { not: null }, collectedAt: null }] }, select: { id: true, description: true, amount: true, dueDate: true, documentNumber: true, customer: { select: { name: true } }, project: { select: { id: true, code: true } } }, orderBy: { dueDate: 'asc' } }),
      db().cost.findMany({ where: { AND: [cw, { paidAt: { gte: firstPast } }] }, select: { amount: true, paidAt: true } }),
      db().revenue.findMany({ where: { AND: [rw, { collectedAt: { gte: firstPast } }] }, select: { amount: true, collectedAt: true } }),
    ]);
    const months = new Map<string, { month: string; inflow: number; outflow: number; forecast: boolean }>();
    for (let k = -back; k < ahead; k++) months.set(shift(k), { month: shift(k), inflow: 0, outflow: 0, forecast: k >= 0 });
    const add = (key: string, field: 'inflow' | 'outflow', v: unknown) => {
      const m = months.get(key);
      if (m) m[field] = fromCents(toCents(m[field]) + toCents(n(v)));
    };
    const thisMonth = shift(0);
    // consuntivo: pagato/incassato nei mesi passati e nel mese in corso fino a oggi
    for (const c of paid) add(monthKey(c.paidAt!), 'outflow', c.amount);
    for (const r of collected) add(monthKey(r.collectedAt!), 'inflow', r.amount);
    // previsione: scadenze aperte; quelle già scadute si considerano nel mese in corso
    for (const c of openCosts) add(c.dueDate! < today ? thisMonth : monthKey(c.dueDate!), 'outflow', c.amount);
    for (const r of openRevs) add(r.dueDate! < today ? thisMonth : monthKey(r.dueDate!), 'inflow', r.amount);
    let cum = 0;
    const series = [...months.values()].map((m) => {
      const net = fromCents(toCents(m.inflow) - toCents(m.outflow));
      cum = fromCents(toCents(cum) + toCents(net));
      return { ...m, net, cumulative: cum };
    });
    const sum = (rows: { amount: Prisma.Decimal }[]) => sumAmounts(rows.map((r) => r.amount.toString()));
    const in30 = new Date(today.getTime() + 30 * 86400000);
    const overdueR = openRevs.filter((r) => r.dueDate! < today);
    const overdueP = openCosts.filter((c) => c.dueDate! < today);
    const days = (d: Date) => Math.round((today.getTime() - d.getTime()) / 86400000);
    const item = (x: any, party: string | null) => ({ id: x.id, description: x.description, documentNumber: x.documentNumber, party, project: x.project, amount: n(x.amount), dueDate: x.dueDate, daysOverdue: days(x.dueDate) });
    return {
      totals: {
        receivablesOpen: sum(openRevs),
        receivablesOverdue: sum(overdueR),
        payablesOpen: sum(openCosts),
        payablesOverdue: sum(overdueP),
        inflowNext30: sum(openRevs.filter((r) => r.dueDate! >= today && r.dueDate! <= in30)),
        outflowNext30: sum(openCosts.filter((c) => c.dueDate! >= today && c.dueDate! <= in30)),
      },
      months: series,
      overdueReceivables: overdueR.map((r) => item(r, r.customer?.name ?? null)),
      overduePayables: overdueP.map((c) => item(c, c.supplier?.name ?? null)),
    };
  }

  /** Redditività per commessa: consuntivo vs budget, produzione, da fatturare, avanzamento. */
  async byProject(f: EconFilters, statuses?: string[]) {
    const scope = await this.projectScope();
    const projects = await db().project.findMany({
      where: {
        companyId: ctx().companyId, deletedAt: null,
        ...(scope ? { id: { in: scope } } : {}),
        ...(f.projectId ? { id: f.projectId } : {}),
        ...(f.customerId ? { customerId: f.customerId } : {}),
        ...(statuses?.length ? { status: { in: statuses } } : {}),
      },
      include: { customer: { select: { name: true } }, manager: { select: { firstName: true, lastName: true } } },
      orderBy: { code: 'asc' },
    });
    const ids = projects.map((p) => p.id);
    const cw = await this.costWhere({ ...f, projectId: undefined });
    const rw = await this.revenueWhere({ ...f, projectId: undefined });
    const [costs, revs, invoiced, sal, lastSal, budgets] = await Promise.all([
      db().cost.groupBy({ by: ['projectId'], where: { AND: [cw, { projectId: { in: ids } }] }, _sum: { amount: true } }),
      db().revenue.groupBy({ by: ['projectId'], where: { AND: [rw, { projectId: { in: ids } }] }, _sum: { amount: true } }),
      db().revenue.groupBy({ by: ['projectId'], where: { AND: [rw, { projectId: { in: ids }, invoiced: true }] }, _sum: { amount: true } }),
      db().workProgress.groupBy({ by: ['projectId'], where: { AND: [await this.salWhere({ ...f, projectId: undefined }), { projectId: { in: ids } }] }, _sum: { amount: true } }),
      db().workProgress.findMany({ where: { projectId: { in: ids }, status: 'approvato', deletedAt: null }, orderBy: { date: 'desc' }, distinct: ['projectId'], select: { projectId: true, percent: true, date: true } }),
      this.currentBudgets(ids),
    ]);
    const get = (arr: { projectId: string | null; _sum: { amount: Prisma.Decimal | null } }[], id: string) => n(arr.find((x) => x.projectId === id)?._sum.amount);
    return projects.map((p) => {
      const revenues = get(revs, p.id);
      const costsV = get(costs, p.id);
      const production = get(sal, p.id);
      const inv = get(invoiced, p.id);
      const b = budgets.get(p.id);
      const bt = AnalyticsService.budgetTotals(b?.current ?? null);
      const bi = AnalyticsService.budgetTotals(b?.initial ?? null);
      const progress = n(lastSal.find((s) => s.projectId === p.id)?.percent);
      // Costo a budget "maturato" in proporzione all'avanzamento: confronto omogeneo a commessa in corso
      const earnedBudgetCost = fromCents(Math.round((toCents(bt.costs) * progress) / 100));
      const v = variance(costsV, earnedBudgetCost);
      // La previsione a finire ha senso solo sull'intera vita della commessa: non con filtri di periodo o parziali
      const partial = !!(f.from || f.to || f.subprojectId || f.categoryId || f.supplierId || f.costCenterId);
      const forecast = partial ? null : forecastAtCompletion({ actualCosts: costsV, budgetCosts: bt.costs, budgetRevenues: bt.revenues, contractAmount: n(p.contractAmount), progressPct: progress });
      return {
        id: p.id, code: p.code, name: p.name, status: p.status, customer: p.customer?.name ?? null,
        manager: p.manager ? `${p.manager.lastName} ${p.manager.firstName}` : null,
        startDate: p.startDate, endDate: p.endDate, contractAmount: n(p.contractAmount),
        ...economicKpis(revenues, costsV),
        production, invoiced: inv, toInvoice: productionToInvoice(production, inv), progress,
        budgetInitial: bi, budgetCurrent: bt, budgetVersion: b?.current?.versionNo ?? null,
        earnedBudgetCost, costVariance: v.value, costVariancePct: v.pct, forecast,
        late: !!(p.endDate && p.status === 'aperta' && p.endDate < new Date() ),
      };
    });
  }

  /** Costi per categoria (aggregati sulla categoria principale) confrontati con il budget corrente. */
  async byCategory(f: EconFilters) {
    const cats = await db().costCategory.findMany({ where: { companyId: ctx().companyId, deletedAt: null } });
    const root = (id: string | null) => {
      if (!id) return null;
      const c = cats.find((x) => x.id === id);
      return c?.parentId ?? c?.id ?? null;
    };
    const grouped = await db().cost.groupBy({ by: ['categoryId'], where: await this.costWhere(f), _sum: { amount: true } });
    const actual = new Map<string | null, number>();
    for (const g of grouped) {
      const r = root(g.categoryId);
      actual.set(r, sumAmounts([actual.get(r) ?? 0, n(g._sum.amount)]));
    }
    const budget = new Map<string | null, number>();
    if (f.projectId) {
      const b = (await this.currentBudgets([f.projectId])).get(f.projectId)?.current;
      for (const l of b?.lines ?? []) {
        if (l.type !== 'costo') continue;
        const r = root(l.costCategoryId);
        budget.set(r, sumAmounts([budget.get(r) ?? 0, l.amount.toString()]));
      }
    }
    const progress = f.projectId ? n((await db().workProgress.findFirst({ where: { projectId: f.projectId, status: 'approvato', deletedAt: null }, orderBy: { date: 'desc' } }))?.percent) : null;
    const keys = new Set([...actual.keys(), ...budget.keys()]);
    const total = sumAmounts([...actual.values()]);
    return [...keys]
      .map((k) => {
        const c = cats.find((x) => x.id === k);
        const a = actual.get(k) ?? 0;
        const bud = budget.get(k) ?? 0;
        const earned = progress != null ? fromCents(Math.round((toCents(bud) * progress) / 100)) : null;
        const v = earned != null ? variance(a, earned) : null;
        return { categoryId: k, code: c?.code ?? '—', name: c?.name ?? 'Senza categoria', kind: c?.kind ?? null, actual: a, share: total ? Math.round((a / total) * 10000) / 100 : 0, budget: bud, earnedBudget: earned, variance: v?.value ?? null, variancePct: v?.pct ?? null };
      })
      .sort((x, y) => y.actual - x.actual);
  }

  /** Aggregazione generica per il generatore di report di Intelligence. */
  async aggregate(dataset: 'costs' | 'revenues', dimension: string, f: EconFilters) {
    const where = dataset === 'costs' ? await this.costWhere(f) : await this.revenueWhere(f);
    if (dimension === 'month') {
      const m = await this.monthly(f);
      return m.map((x) => ({ key: x.month, label: x.month, value: dataset === 'costs' ? x.costs : x.revenues }));
    }
    const fieldMap: Record<string, { by: string; model: string; title: (r: any) => string }> = {
      project: { by: 'projectId', model: 'project', title: (r) => `${r.code} · ${r.name}` },
      subproject: { by: 'subprojectId', model: 'subproject', title: (r) => `${r.code} · ${r.name}` },
      category: { by: 'categoryId', model: dataset === 'costs' ? 'costCategory' : 'revenueCategory', title: (r) => `${r.code} · ${r.name}` },
      supplier: { by: 'supplierId', model: 'supplier', title: (r) => r.name },
      customer: { by: 'customerId', model: 'customer', title: (r) => r.name },
      costCenter: { by: 'costCenterId', model: 'costCenter', title: (r) => `${r.code} · ${r.name}` },
    };
    const fm = fieldMap[dimension];
    if (!fm || (dataset === 'revenues' && ['supplier', 'costCenter'].includes(dimension)) || (dataset === 'costs' && dimension === 'customer')) return [];
    const grouped = await (db() as any)[dataset === 'costs' ? 'cost' : 'revenue'].groupBy({ by: [fm.by], where, _sum: { amount: true }, _count: true });
    const ids = grouped.map((g: any) => g[fm.by]).filter(Boolean);
    const refs = await (db() as any)[fm.model].findMany({ where: { id: { in: ids } } });
    return grouped
      .map((g: any) => {
        const ref = refs.find((r: any) => r.id === g[fm.by]);
        return { key: g[fm.by] ?? 'none', label: ref ? fm.title(ref) : '(non assegnato)', value: n(g._sum.amount), count: g._count };
      })
      .sort((a: any, b: any) => b.value - a.value);
  }
}
