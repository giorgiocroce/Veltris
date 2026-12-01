import { Body, Controller, Get, Param, Post, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { fmtEur, fmtPct, KPI_DEFINITIONS } from '@veltris/shared';
import { ctx, db } from '../core/context';
import { Perm, AnyPerm } from '../core/decorators';
import { ExportService } from '../core/export.service';
import { AuditService } from '../core/audit.service';
import { fileHeaders, MIME } from '../core/query';
import { invalid } from '../core/errors';
import { AnalyticsService, parseFilters } from './analytics.service';
import { ImportService } from './import.service';

@Controller('finance')
export class FinanceController {
  constructor(private analytics: AnalyticsService, private exporter: ExportService, private audit: AuditService, private imports: ImportService) {}

  @Get('kpi-definitions')
  definitions() {
    return KPI_DEFINITIONS;
  }

  /** Cruscotto economico: KPI, andamento mensile, redditività per commessa, costi per categoria. */
  @Get('analysis')
  @Perm('finance.analysis.view')
  async analysis(@Query() q: Record<string, string>) {
    const f = parseFilters(q);
    const [totals, monthly, projects, categories] = await Promise.all([
      this.analytics.totals(f),
      this.analytics.monthly(f),
      this.analytics.byProject(f, q.status ? q.status.split(',') : undefined),
      this.analytics.byCategory(f),
    ]);
    return { filters: f, totals, monthly, projects, categories };
  }

  /** Flussi di cassa: consuntivo degli ultimi 6 mesi, previsione dei prossimi 6, crediti e debiti scaduti. */
  @Get('cashflow')
  @Perm('finance.analysis.view')
  async cashflow(@Query('projectId') projectId?: string) {
    return this.analytics.cashflow(projectId || undefined);
  }

  @Get('budget-compare/:projectId')
  @AnyPerm('finance.budget.view', 'finance.analysis.view')
  async budgetCompare(@Param('projectId') projectId: string) {
    const [categories, projects] = await Promise.all([this.analytics.byCategory({ projectId }), this.analytics.byProject({ projectId })]);
    if (!projects.length) throw invalid('Commessa non trovata');
    return { project: projects[0], categories };
  }

  @Get('report')
  @Perm('finance.analysis.export')
  async report(@Query() q: Record<string, string>, @Res({ passthrough: true }) res: any) {
    const f = parseFilters(q);
    const format = q.format === 'xlsx' ? 'xlsx' : 'pdf';
    const [totals, projects, categories] = await Promise.all([this.analytics.totals(f), this.analytics.byProject(f), this.analytics.byCategory(f)]);
    const company = await db().company.findUniqueOrThrow({ where: { id: ctx().companyId } });
    const period = `Periodo: ${f.from ? f.from.split('-').reverse().join('/') : 'inizio'} – ${f.to ? f.to.split('-').reverse().join('/') : 'oggi'}`;
    const filtersDesc = await this.describeFilters(f);
    const projCols = [
      { header: 'Commessa', key: 'label' }, { header: 'Ricavi', key: 'revenues', type: 'money' as const }, { header: 'Costi', key: 'costs', type: 'money' as const },
      { header: 'Margine', key: 'margin', type: 'money' as const }, { header: 'Marg. %', key: 'marginPct', type: 'percent' as const },
      { header: 'Produzione', key: 'production', type: 'money' as const }, { header: 'Da fatturare', key: 'toInvoice', type: 'money' as const },
      { header: 'Avanz. %', key: 'progress', type: 'percent' as const }, { header: 'Scost. costi', key: 'costVariance', type: 'money' as const },
    ];
    const projRows = projects.filter((p) => p.revenues || p.costs).map((p) => ({ ...p, label: `${p.code} ${p.name}` }));
    const catCols = [{ header: 'Categoria', key: 'label' }, { header: 'Costi', key: 'actual', type: 'money' as const }, { header: 'Incidenza su costi %', key: 'share', type: 'percent' as const }];
    const catRows = categories.map((c) => ({ ...c, label: `${c.code} ${c.name}` }));
    await this.audit.log('export', 'finance_report', null, undefined, { format, filters: f });
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'xlsx') {
      const rows = projRows;
      const buf = await this.exporter.xlsx('Report economico', projCols, rows, [company.name, period, ...filtersDesc, `Ricavi ${fmtEur(totals.revenues)} · Costi ${fmtEur(totals.costs)} · Margine ${fmtEur(totals.margin)} (${fmtPct(totals.marginPct)})`]);
      fileHeaders(res, `report-economico-${stamp}.xlsx`, MIME.xlsx);
      return new StreamableFile(buf);
    }
    const buf = await this.exporter.pdf({
      title: 'Report economico',
      subtitle: period,
      company: company.name,
      meta: filtersDesc,
      landscape: true,
      kpis: [
        { label: 'Ricavi', value: fmtEur(totals.revenues, 0) }, { label: 'Costi', value: fmtEur(totals.costs, 0) },
        { label: 'Margine lordo', value: fmtEur(totals.margin, 0) }, { label: 'Marginalità', value: fmtPct(totals.marginPct) },
        { label: 'Incidenza costi', value: fmtPct(totals.costIncidencePct) }, { label: 'Produzione da fatturare', value: fmtEur(totals.toInvoice, 0) },
      ],
      sections: [
        { title: 'Redditività per commessa', columns: projCols, rows: projRows },
        { title: 'Costi per categoria', columns: catCols, rows: catRows },
      ],
    });
    fileHeaders(res, `report-economico-${stamp}.pdf`, MIME.pdf);
    return new StreamableFile(buf);
  }

  private async describeFilters(f: ReturnType<typeof parseFilters>) {
    const out: string[] = [];
    if (f.projectId) {
      const p = await db().project.findUnique({ where: { id: f.projectId } });
      if (p) out.push(`Commessa: ${p.code} ${p.name}`);
    }
    if (f.customerId) out.push(`Cliente: ${(await db().customer.findUnique({ where: { id: f.customerId } }))?.name ?? ''}`);
    if (f.supplierId) out.push(`Fornitore: ${(await db().supplier.findUnique({ where: { id: f.supplierId } }))?.name ?? ''}`);
    if (f.categoryId) out.push(`Categoria: ${(await db().costCategory.findUnique({ where: { id: f.categoryId } }))?.name ?? ''}`);
    if (f.costCenterId) out.push(`Centro di costo: ${(await db().costCenter.findUnique({ where: { id: f.costCenterId } }))?.name ?? ''}`);
    return out;
  }

  // ───────── Importazione Excel/CSV ─────────
  @Get('imports')
  @Perm('finance.import.create')
  listImports() {
    return db().importJob.findMany({ where: { companyId: ctx().companyId }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, target: true, fileName: true, status: true, totalRows: true, validRows: true, importedRows: true, createdAt: true } });
  }

  @Get('imports/fields')
  @Perm('finance.import.create')
  importFields() {
    return this.imports.targets();
  }

  @Post('imports')
  @Perm('finance.import.create')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } }))
  upload(@UploadedFile() file: Express.Multer.File, @Body('target') target: string) {
    return this.imports.upload(file, target);
  }

  @Get('imports/:id')
  @Perm('finance.import.create')
  getImport(@Param('id') id: string) {
    return this.imports.get(id);
  }

  @Post('imports/:id/validate')
  @Perm('finance.import.create')
  validate(@Param('id') id: string, @Body() body: { mapping?: Record<string, string>; options?: { dateFormat?: string } }) {
    return this.imports.validate(id, body?.mapping ?? {}, body?.options ?? {});
  }

  @Post('imports/:id/confirm')
  @Perm('finance.import.create')
  confirm(@Param('id') id: string, @Body() body: { skipDuplicates?: boolean }) {
    return this.imports.confirm(id, body?.skipDuplicates !== false);
  }

  @Post('imports/:id/revert')
  @Perm('finance.import.create')
  revert(@Param('id') id: string) {
    return this.imports.revert(id);
  }
}
