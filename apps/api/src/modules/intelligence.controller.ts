import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import { economicKpis, fmtEur } from '@veltris/shared';
import { ctx, db } from '../core/context';
import { AnyPerm, Perm } from '../core/decorators';
import { ExportService } from '../core/export.service';
import { AuditService } from '../core/audit.service';
import { fileHeaders, MIME } from '../core/query';
import { invalid } from '../core/errors';
import { AnalyticsService, parseFilters } from './analytics.service';

const iso = (d: Date) => d.toISOString().slice(0, 10);

export const WIDGETS = [
  { key: 'kpi_projects', label: 'Commesse attive', perm: 'operations.project.view' },
  { key: 'kpi_sites', label: 'Cantieri attivi', perm: 'operations.site.view' },
  { key: 'kpi_revenues', label: 'Ricavi da inizio anno', perm: 'finance.analysis.view' },
  { key: 'kpi_costs', label: 'Costi da inizio anno', perm: 'finance.analysis.view' },
  { key: 'kpi_margin', label: 'Marginalità da inizio anno', perm: 'finance.analysis.view' },
  { key: 'kpi_to_invoice', label: 'Produzione da fatturare', perm: 'finance.analysis.view' },
  { key: 'trend', label: 'Andamento economico (12 mesi)', perm: 'finance.analysis.view' },
  { key: 'projects_margin', label: 'Marginalità per commessa', perm: 'finance.analysis.view' },
  { key: 'deadlines', label: 'Scadenze imminenti', perm: null },
  { key: 'tasks', label: 'Attività da completare', perm: 'operations.task.view' },
  { key: 'issues', label: 'Segnalazioni aperte', perm: 'operations.issue.view' },
  { key: 'safety', label: 'Indicatori di sicurezza', perm: 'safety.record.view' },
  { key: 'people', label: 'Situazione del personale', perm: 'people.employee.view' },
  { key: 'approvals', label: 'Approvazioni in attesa', perm: null },
];

const DEFAULT_LAYOUTS: Record<string, string[]> = {
  direzione: ['kpi_projects', 'kpi_revenues', 'kpi_costs', 'kpi_margin', 'trend', 'projects_margin', 'deadlines', 'safety'],
  controller: ['kpi_revenues', 'kpi_costs', 'kpi_margin', 'kpi_to_invoice', 'trend', 'projects_margin', 'deadlines', 'approvals'],
  responsabile_tecnico: ['kpi_projects', 'kpi_sites', 'tasks', 'issues', 'deadlines', 'approvals'],
  responsabile_sicurezza: ['kpi_sites', 'safety', 'deadlines', 'issues'],
  hr_manager: ['people', 'deadlines', 'approvals'],
  responsabile_cantiere: ['kpi_projects', 'kpi_sites', 'tasks', 'issues', 'deadlines', 'approvals'],
  dipendente: ['tasks', 'deadlines'],
};
const DEFAULT = ['kpi_projects', 'kpi_sites', 'kpi_revenues', 'kpi_costs', 'kpi_margin', 'kpi_to_invoice', 'trend', 'projects_margin', 'deadlines', 'tasks', 'issues', 'safety', 'approvals'];

@Controller()
export class IntelligenceController {
  constructor(private analytics: AnalyticsService, private exporter: ExportService, private audit: AuditService) {}

  /** Dashboard principale: i widget dipendono dai permessi del ruolo e dalle scelte dell'utente. */
  @Get('dashboard')
  async dashboard(@Query('modules') modules?: string) {
    const c = ctx();
    const p = c.perms;
    const available = WIDGETS.filter((w) => !w.perm || p.has(w.perm));
    const saved = (await db().dashboardLayout.findUnique({ where: { userId: c.user.id } }))?.widgets as string[] | undefined;
    const layout = (saved ?? DEFAULT_LAYOUTS[c.roleKey] ?? DEFAULT).filter((k) => available.some((w) => w.key === k));
    const today = new Date();
    const yearStart = `${today.getUTCFullYear()}-01-01`;
    const data: Record<string, unknown> = {};
    const want = (k: string) => layout.includes(k);
    const scope = await this.analytics.projectScope();
    const projectWhere = { companyId: c.companyId, deletedAt: null, ...(scope ? { id: { in: scope } } : {}) };

    if (want('kpi_projects')) data.kpi_projects = { active: await db().project.count({ where: { ...projectWhere, status: 'aperta' } }), offers: await db().project.count({ where: { ...projectWhere, status: 'offerta' } }) };
    if (want('kpi_sites')) data.kpi_sites = { active: await db().constructionSite.count({ where: { companyId: c.companyId, deletedAt: null, status: 'attivo', ...(scope ? { projectId: { in: scope } } : {}) } }) };
    if (['kpi_revenues', 'kpi_costs', 'kpi_margin', 'kpi_to_invoice'].some(want)) {
      const t = await this.analytics.totals({ from: yearStart, to: iso(today) });
      const prevYear = today.getUTCFullYear() - 1;
      const prev = await this.analytics.totals({ from: `${prevYear}-01-01`, to: `${prevYear}-${iso(today).slice(5)}` });
      data.economics = { current: t, previous: prev };
    }
    if (want('trend')) {
      const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
      data.trend = await this.analytics.monthly({ from: iso(from), to: iso(today) });
    }
    if (want('projects_margin')) data.projects_margin = (await this.analytics.byProject({}, ['aperta'])).map((x) => ({ id: x.id, code: x.code, name: x.name, revenues: x.revenues, costs: x.costs, marginPct: x.marginPct, progress: x.progress, costVariancePct: x.costVariancePct, forecast: x.forecast }));
    if (want('deadlines')) {
      // con `modules` (ufficio scelto) la dashboard mostra solo le scadenze di quei moduli
      const only = modules ? modules.split(',') : null;
      const allowedModules = ['operations', 'safety', 'people', 'core'].filter((m) => [...p].some((x) => x.startsWith(`${m}.`)) && (!only || only.includes(m)));
      const where: any = { companyId: c.companyId, status: 'open', module: { in: allowedModules }, dueDate: { lte: new Date(Date.now() + 30 * 86400000) } };
      if (!p.has('people.employee.view') && c.employeeId) where.link = { contains: c.employeeId };
      const [items, overdue] = await Promise.all([db().deadline.findMany({ where, orderBy: { dueDate: 'asc' }, take: 8 }), db().deadline.count({ where: { ...where, dueDate: { lt: new Date(iso(today)) } } })]);
      data.deadlines = { items, overdue, total: await db().deadline.count({ where }) };
    }
    if (want('tasks')) {
      const where: any = { companyId: c.companyId, deletedAt: null, status: { in: ['da_fare', 'in_corso', 'bloccata'] }, project: { status: 'aperta' }, ...(scope ? { projectId: { in: scope } } : {}) };
      if (c.roleKey === 'dipendente' && c.employeeId) where.assigneeId = c.employeeId;
      data.tasks = { items: await db().task.findMany({ where, include: { project: { select: { code: true } } }, orderBy: { endDate: 'asc' }, take: 8 }), total: await db().task.count({ where }), blocked: await db().task.count({ where: { ...where, status: 'bloccata' } }) };
    }
    if (want('issues')) {
      const where: any = { companyId: c.companyId, deletedAt: null, status: { in: ['aperta', 'in_lavorazione'] }, ...(scope ? { projectId: { in: scope } } : {}) };
      data.issues = { items: await db().issue.findMany({ where, include: { project: { select: { code: true } } }, orderBy: [{ severity: 'desc' }, { dueDate: 'asc' }], take: 8 }), total: await db().issue.count({ where }), safetyOpen: p.has('safety.record.view') ? await db().safetyRecord.count({ where: { companyId: c.companyId, deletedAt: null, status: { not: 'chiusa' } } }) : null };
    }
    if (want('safety')) {
      const yearStartD = new Date(`${yearStart}T00:00:00Z`);
      const [incidents, nearMiss, nc, expired] = await Promise.all([
        db().safetyRecord.count({ where: { companyId: c.companyId, deletedAt: null, type: 'incidente', date: { gte: yearStartD } } }),
        db().safetyRecord.count({ where: { companyId: c.companyId, deletedAt: null, type: 'quasi_incidente', date: { gte: yearStartD } } }),
        db().safetyRecord.count({ where: { companyId: c.companyId, deletedAt: null, type: 'non_conformita', status: { not: 'chiusa' } } }),
        db().deadline.count({ where: { companyId: c.companyId, module: 'safety', status: 'open', dueDate: { lt: new Date(iso(today)) } } }),
      ]);
      data.safety = { incidents, nearMiss, openNc: nc, expired };
    }
    if (want('people')) {
      const [active, onLeave, pendingLeaves] = await Promise.all([
        db().employee.count({ where: { companyId: c.companyId, deletedAt: null, status: 'attivo' } }),
        db().leaveRequest.count({ where: { companyId: c.companyId, deletedAt: null, status: 'approvata', fromDate: { lte: today }, toDate: { gte: new Date(iso(today)) } } }),
        db().leaveRequest.count({ where: { companyId: c.companyId, deletedAt: null, status: 'richiesta' } }),
      ]);
      data.people = { active, onLeave, pendingLeaves };
    }
    if (want('approvals')) {
      const items: { key: string; label: string; count: number; href: string }[] = [];
      const add = async (perm: string, key: string, label: string, href: string, model: string, from: string) => {
        if (!p.has(perm)) return;
        const n = await (db() as any)[model].count({ where: { companyId: c.companyId, deletedAt: null, status: from, ...(scope && model !== 'leaveRequest' ? { projectId: { in: scope } } : {}) } });
        if (n) items.push({ key, label, count: n, href });
      };
      await add('people.timesheet.approve', 'timesheets', 'Ore da approvare', '/people/ore', 'timesheetEntry', 'bozza');
      await add('people.leave.approve', 'leaves', 'Richieste di ferie e permessi', '/people/ferie', 'leaveRequest', 'richiesta');
      await add('operations.sal.approve', 'sal', 'SAL da approvare', '/operations/sal', 'workProgress', 'bozza');
      await add('finance.budget.approve', 'budgets', 'Budget da approvare', '/finance/budget', 'budget', 'bozza');
      data.approvals = items;
    }
    return { layout, available: available.map(({ key, label }) => ({ key, label })), data, role: c.roleKey };
  }

  /** Cruscotto direzionale: confronto periodo su periodo, andamento, commesse, personale, sicurezza. */
  @Get('intelligence/overview')
  @Perm('intelligence.dashboard.view')
  async overview(@Query() q: Record<string, string>) {
    const f = parseFilters(q);
    const today = new Date();
    const to = f.to ?? iso(today);
    const from = f.from ?? `${to.slice(0, 4)}-01-01`;
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
    const prevTo = iso(new Date(Date.parse(from) - 86400000));
    const prevFrom = iso(new Date(Date.parse(prevTo) - days * 86400000));
    const p = ctx().perms;
    const canFin = p.has('finance.analysis.view');
    const trendFrom = iso(new Date(Date.UTC(Number(to.slice(0, 4)) - 1, Number(to.slice(5, 7)) - 12, 1)));
    const [current, previous, trend, projects, topSuppliers, statusCounts] = await Promise.all([
      canFin ? this.analytics.totals({ ...f, from, to }) : null,
      canFin ? this.analytics.totals({ ...f, from: prevFrom, to: prevTo }) : null,
      canFin ? this.analytics.monthly({ ...f, from: trendFrom, to }) : null,
      canFin ? this.analytics.byProject({ ...f, from: undefined, to }) : null,
      canFin ? this.analytics.aggregate('costs', 'supplier', { ...f, from, to }) : null,
      db().project.groupBy({ by: ['status'], where: { companyId: ctx().companyId, deletedAt: null }, _count: true }),
    ]);
    return {
      period: { from, to, prevFrom, prevTo },
      current, previous, trend,
      projects,
      topSuppliers: topSuppliers?.slice(0, 8) ?? null,
      projectStatus: Object.fromEntries(statusCounts.map((s) => [s.status, s._count])),
    };
  }

  /** Generatore di report: misura × dimensione × filtri, con esportazione. */
  @Get('intelligence/report')
  @Perm('intelligence.report.view')
  async report(@Query() q: Record<string, string>, @Res({ passthrough: true }) res: any) {
    const dataset = q.dataset as 'costs' | 'revenues' | 'economics';
    const dimension = q.dimension || 'project';
    if (!['costs', 'revenues', 'economics'].includes(dataset)) throw invalid('Dataset non valido');
    if (!ctx().perms.has('finance.analysis.view')) throw invalid('Per i report economici serve il permesso di analisi Finance');
    const f = parseFilters(q);
    let rows: { label: string; revenues?: number; costs?: number; value?: number; margin?: number; marginPct?: number | null; count?: number }[];
    if (dataset === 'economics') {
      const [c, r]: { key: string; label: string; value: number }[][] = await Promise.all([this.analytics.aggregate('costs', dimension, f), this.analytics.aggregate('revenues', dimension, f)]);
      const keys = new Map<string, string>();
      for (const x of [...c, ...r]) keys.set(x.key, x.label);
      rows = [...keys.entries()].map(([k, label]) => {
        const kp = economicKpis(r.find((x) => x.key === k)?.value ?? 0, c.find((x) => x.key === k)?.value ?? 0);
        return { label, revenues: kp.revenues, costs: kp.costs, margin: kp.margin, marginPct: kp.marginPct };
      });
      rows.sort((a, b) => (dimension === 'month' ? a.label.localeCompare(b.label) : (b.revenues ?? 0) - (a.revenues ?? 0)));
    } else {
      rows = (await this.analytics.aggregate(dataset, dimension, f)).map((x: any) => ({ label: x.label, value: x.value, count: x.count }));
    }
    if (!q.format) return { dataset, dimension, filters: f, rows };
    if (!ctx().perms.has('intelligence.report.export')) throw invalid('Non hai il permesso di esportare i report');
    const dimLabel: Record<string, string> = { project: 'Commessa', subproject: 'Sottocommessa', category: 'Categoria', supplier: 'Fornitore', customer: 'Cliente', costCenter: 'Centro di costo', month: 'Mese' };
    const cols = dataset === 'economics'
      ? [{ header: dimLabel[dimension] ?? 'Voce', key: 'label' }, { header: 'Ricavi', key: 'revenues', type: 'money' as const }, { header: 'Costi', key: 'costs', type: 'money' as const }, { header: 'Margine', key: 'margin', type: 'money' as const }, { header: 'Marginalità %', key: 'marginPct', type: 'percent' as const }]
      : [{ header: dimLabel[dimension] ?? 'Voce', key: 'label' }, { header: dataset === 'costs' ? 'Costi' : 'Ricavi', key: 'value', type: 'money' as const }, { header: 'Movimenti', key: 'count', type: 'number' as const }];
    const company = await db().company.findUniqueOrThrow({ where: { id: ctx().companyId } });
    const title = `Report ${dataset === 'economics' ? 'economico' : dataset === 'costs' ? 'costi' : 'ricavi'} per ${(dimLabel[dimension] ?? dimension).toLowerCase()}`;
    const period = `Periodo: ${f.from ?? 'inizio'} – ${f.to ?? 'oggi'}`;
    await this.audit.log('export', 'intelligence_report', null, undefined, { dataset, dimension, format: q.format });
    const stamp = iso(new Date());
    if (q.format === 'xlsx') {
      fileHeaders(res, `report-${dataset}-${dimension}-${stamp}.xlsx`, MIME.xlsx);
      return new StreamableFile(await this.exporter.xlsx(title, cols, rows as any, [company.name, period]));
    }
    if (q.format === 'csv') {
      fileHeaders(res, `report-${dataset}-${dimension}-${stamp}.csv`, MIME.csv);
      return new StreamableFile(this.exporter.csv(cols, rows as any));
    }
    const total = rows.reduce((a, r) => a + (r.value ?? r.revenues ?? 0), 0);
    fileHeaders(res, `report-${dataset}-${dimension}-${stamp}.pdf`, MIME.pdf);
    return new StreamableFile(await this.exporter.pdf({ title, subtitle: period, company: company.name, columns: cols, rows: rows as any, kpis: [{ label: 'Totale', value: fmtEur(total) }, { label: 'Voci', value: String(rows.length) }] }));
  }
}
