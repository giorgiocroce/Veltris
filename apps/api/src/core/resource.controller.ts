import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, StreamableFile } from '@nestjs/common';
import { RESOURCES, relationName } from '@veltris/shared';
import { ResourceService } from './resource.service';
import { ExportService, Column } from './export.service';
import { AuditService } from './audit.service';
import { fileHeaders, MIME, parseListQuery } from './query';
import { ctx, db } from './context';
import { invalid } from './errors';

/** API generica per tutte le risorse dichiarate in @veltris/shared (elenco, dettaglio, CRUD, approvazione, export). */
@Controller('r/:key')
export class ResourceController {
  constructor(private svc: ResourceService, private exporter: ExportService, private audit: AuditService) {}

  @Get()
  list(@Param('key') key: string, @Query() q: Record<string, any>) {
    return this.svc.list(key, parseListQuery(q));
  }

  @Get('options')
  options(@Param('key') key: string, @Query() q: Record<string, string>) {
    const { q: term, ...params } = q;
    return this.svc.options(key, term, params);
  }

  @Get('export')
  async export(@Param('key') key: string, @Query() q: Record<string, any>, @Res({ passthrough: true }) res: any) {
    const def = this.svc.def(key);
    this.svc.assert(def, 'export');
    const format = (q.format || 'xlsx') as 'xlsx' | 'csv' | 'pdf';
    if (!['xlsx', 'csv', 'pdf'].includes(format)) throw invalid('Formato non supportato');
    const rows = await this.svc.all(key, parseListQuery(q));
    const sensitiveOk = ctx().perms.has('people.sensitive.view');
    const fields = def.fields.filter((f) => !f.sensitive || sensitiveOk).filter((f) => format !== 'pdf' || f.list);
    const columns: Column[] = fields.map((f) => ({
      header: f.label,
      key: f.name,
      type: f.type === 'money' ? 'money' : f.type === 'date' ? 'date' : ['number', 'integer'].includes(f.type) ? 'number' : f.type === 'percent' ? 'percent' : 'text',
    }));
    const flat = rows.map((r: any) => {
      const o: Record<string, unknown> = {};
      for (const f of fields) o[f.name] = ['money', 'number', 'integer', 'percent', 'date'].includes(f.type) ? r[f.name] : this.svc.fieldLabel(def, f, r);
      return o;
    });
    const company = await db().company.findUniqueOrThrow({ where: { id: ctx().companyId } });
    const meta = [`${company.name} · estratto il ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} da ${ctx().user.firstName} ${ctx().user.lastName}`, `${rows.length} righe`];
    await this.audit.log('export', def.key, null, undefined, { format, rows: rows.length, filters: parseListQuery(q).filters });
    const stamp = new Date().toISOString().slice(0, 10);
    const name = `${def.labelPlural.toLowerCase().replace(/\s+/g, '-')}-${stamp}.${format}`;
    let buf: Buffer;
    if (format === 'xlsx') buf = await this.exporter.xlsx(def.labelPlural, columns, flat, meta);
    else if (format === 'csv') buf = this.exporter.csv(columns, flat);
    else buf = await this.exporter.pdf({ title: def.labelPlural, company: company.name, meta, columns, rows: flat, landscape: columns.length > 6 });
    fileHeaders(res, name, MIME[format]);
    return new StreamableFile(buf);
  }

  @Get(':id')
  get(@Param('key') key: string, @Param('id') id: string) {
    return this.svc.get(key, id);
  }

  @Get(':id/history')
  async history(@Param('key') key: string, @Param('id') id: string) {
    const def = this.svc.def(key);
    this.svc.assert(def, 'view');
    await this.svc.findScoped(def, id, false);
    return db().auditLog.findMany({ where: { entityType: key, entityId: id }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Get(':id/related')
  async related(@Param('key') key: string, @Param('id') id: string) {
    // Elenco delle risorse che fanno riferimento a questo record (per i collegamenti tra moduli)
    const def = this.svc.def(key);
    this.svc.assert(def, 'view');
    await this.svc.findScoped(def, id, false);
    const out: { resource: string; field: string; label: string; count: number }[] = [];
    for (const other of Object.values(RESOURCES)) {
      if (!ctx().perms.has(`${other.module}.${other.perm}.view`)) continue;
      for (const f of other.fields) {
        if (f.type === 'ref' && f.ref === key && relationName(f.name) !== 'parent') {
          const where = { AND: [{ [f.name]: id }, await this.svc.scope(other)] };
          const count = await (db() as any)[other.model].count({ where });
          if (count) out.push({ resource: other.key, field: f.name, label: other.labelPlural, count });
        }
      }
    }
    return out;
  }

  @Post()
  create(@Param('key') key: string, @Body() body: unknown) {
    return this.svc.create(key, body);
  }

  @Post('approve')
  approveMany(@Param('key') key: string, @Body() body: { ids: string[]; reject?: boolean }) {
    if (!Array.isArray(body?.ids) || !body.ids.length) throw invalid('Nessun elemento selezionato');
    return this.svc.approve(key, body.ids, !!body.reject);
  }

  @Patch(':id')
  update(@Param('key') key: string, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.update(key, id, body);
  }

  @Post(':id/approve')
  approve(@Param('key') key: string, @Param('id') id: string) {
    return this.svc.approve(key, [id]);
  }

  @Post(':id/reject')
  reject(@Param('key') key: string, @Param('id') id: string) {
    return this.svc.approve(key, [id], true);
  }

  @Delete(':id')
  remove(@Param('key') key: string, @Param('id') id: string) {
    return this.svc.remove(key, id);
  }
}
