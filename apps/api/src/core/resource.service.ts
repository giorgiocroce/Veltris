import { Injectable } from '@nestjs/common';
import { RESOURCES, ResourceDef, ResourceKey, getResource, relationName, resourceSchema, formatZodError, FieldDef, Action } from '@veltris/shared';
import { syncDeadlines, Prisma } from '@veltris/db';
import { ctx, db } from './context';
import { AuditService } from './audit.service';
import { AppError, conflict, forbidden, invalid, notFound } from './errors';
import { toDate, toDecimal } from './serialize';
import { HOOKS } from './resource.hooks';

/** Campi nullable per modello (dal DMMF di Prisma): servono per ordinare mettendo i vuoti in fondo. */
const NULLABLE = new Map<string, Set<string>>(
  Prisma.dmmf.datamodel.models.map((m) => [m.name.charAt(0).toLowerCase() + m.name.slice(1), new Set(m.fields.filter((f) => !f.isRequired).map((f) => f.name))]),
);
const orderOf = (model: string, field: string, dir: 'asc' | 'desc') => (NULLABLE.get(model)?.has(field) ? { [field]: { sort: dir, nulls: 'last' } } : { [field]: dir });

const NO_ID = '00000000-0000-0000-0000-000000000000';
const DEADLINE_SOURCES = new Set<ResourceKey>(['contracts', 'trainingRecords', 'medicalFitness', 'ppeDeliveries', 'safetyDocuments', 'safetyRecords', 'suppliers', 'tasks', 'issues', 'employees', 'projects']);

export interface ListQuery {
  page?: number;
  pageSize?: number;
  sort?: string;
  dir?: 'asc' | 'desc';
  q?: string;
  filters?: Record<string, string>;
}

@Injectable()
export class ResourceService {
  constructor(private audit: AuditService) {}

  def(key: string): ResourceDef {
    const d = getResource(key);
    if (!d) throw notFound('Risorsa sconosciuta');
    return d;
  }

  permCode(def: ResourceDef, action: Action) {
    return `${def.module}.${def.perm}.${action}`;
  }

  can(def: ResourceDef, action: Action) {
    return ctx().perms.has(this.permCode(def, action));
  }

  assert(def: ResourceDef, action: Action) {
    if (!this.can(def, action)) throw forbidden();
  }

  delegate(def: ResourceDef): any {
    return (db() as any)[def.model];
  }

  /** Commesse visibili a chi ha l'ambito "solo assegnate": responsabile di commessa, di cantiere o assegnato a un cantiere. */
  async assignedProjectIds(): Promise<string[]> {
    const c = ctx();
    if (c.assignedProjectIds) return c.assignedProjectIds;
    if (!c.employeeId) return (c.assignedProjectIds = []);
    const today = new Date();
    const rows = await db().project.findMany({
      where: {
        companyId: c.companyId,
        deletedAt: null,
        OR: [
          { managerId: c.employeeId },
          { sites: { some: { managerId: c.employeeId, deletedAt: null } } },
          { sites: { some: { deletedAt: null, assignments: { some: { employeeId: c.employeeId, deletedAt: null, OR: [{ endDate: null }, { endDate: { gte: today } }] } } } } },
        ],
      },
      select: { id: true },
    });
    return (c.assignedProjectIds = rows.map((r) => r.id));
  }

  /** Condizioni di visibilità: azienda, record non eliminati, ambito commesse, record personali. */
  async scope(def: ResourceDef): Promise<Record<string, unknown>> {
    const c = ctx();
    const and: Record<string, unknown>[] = [{ companyId: c.companyId }, { deletedAt: null }];
    if (c.dataScope === 'assigned') {
      const ids = await this.assignedProjectIds();
      if (def.projectField) {
        and.push({ [def.projectField]: { in: ids } });
      }
      if (def.siteField) and.push({ OR: [{ [def.siteField]: null }, { site: { projectId: { in: ids } } }] });
    }
    if (def.employeeField && !c.perms.has('people.employee.view')) {
      and.push({ [def.employeeField]: c.employeeId ?? NO_ID });
    }
    return { AND: and };
  }

  include(def: ResourceDef) {
    const inc: Record<string, unknown> = {};
    for (const f of def.fields) {
      if (f.type !== 'ref' || !f.ref) continue;
      const target = RESOURCES[f.ref];
      const select: Record<string, boolean> = { id: true };
      for (const t of target.titleFields) select[t] = true;
      inc[relationName(f.name)] = { select };
    }
    return inc;
  }

  private hideSensitive(def: ResourceDef, row: any) {
    if (!row || ctx().perms.has('people.sensitive.view')) return row;
    for (const f of def.fields) if (f.sensitive) delete row[f.name];
    return row;
  }

  decorate(def: ResourceDef, row: any) {
    if (!row) return row;
    this.hideSensitive(def, row);
    row._locked = !!(def.lockedWhen && def.lockedWhen.values.includes(row[def.lockedWhen.field]));
    if (def.approvable) row._approvable = def.approvable.from.includes(row[def.approvable.field]) && this.can(def, 'approve');
    return row;
  }

  buildWhere(def: ResourceDef, q: ListQuery, scope: Record<string, unknown>) {
    const and: unknown[] = [scope];
    if (q.q && q.q.trim()) {
      const term = q.q.trim().slice(0, 100);
      and.push({ OR: def.searchFields.map((f) => ({ [f]: { contains: term, mode: 'insensitive' } })) });
    }
    for (const [key, raw] of Object.entries(q.filters ?? {})) {
      if (raw === '' || raw == null) continue;
      const [name, op] = key.split('.');
      const f = def.fields.find((x) => x.name === name);
      if (!f) continue;
      if (f.type === 'date' || f.type === 'money' || f.type === 'number' || f.type === 'integer') {
        const v = f.type === 'date' ? toDate(raw) : Number(raw);
        if (op === 'from') and.push({ [name]: { gte: v } });
        else if (op === 'to') and.push({ [name]: { lte: v } });
        else and.push({ [name]: v });
      } else if (f.type === 'boolean') {
        and.push({ [name]: raw === 'true' });
      } else if (raw === '__null') {
        and.push({ [name]: null });
      } else {
        const values = raw.split(',').filter(Boolean);
        and.push({ [name]: values.length > 1 ? { in: values } : values[0] });
      }
    }
    return { AND: and };
  }

  async list(key: string, q: ListQuery) {
    const def = this.def(key);
    this.assert(def, 'view');
    const where = this.buildWhere(def, q, await this.scope(def));
    const pageSize = Math.min(Math.max(Number(q.pageSize) || 25, 1), 500);
    const page = Math.max(Number(q.page) || 1, 1);
    const sortField = q.sort && (def.fields.some((f) => f.name === q.sort && f.type !== 'ref') || ['createdAt', 'updatedAt'].includes(q.sort)) ? q.sort : def.defaultSort.field;
    const dir = q.dir === 'asc' || q.dir === 'desc' ? q.dir : def.defaultSort.dir;
    const d = this.delegate(def);
    const [items, total] = await Promise.all([
      d.findMany({ where, include: this.include(def), orderBy: [orderOf(def.model, sortField, dir), { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      d.count({ where }),
    ]);
    return { items: items.map((r: any) => this.decorate(def, r)), total, page, pageSize };
  }

  /** Tutte le righe che soddisfano i filtri (per esportazioni), con un limite di sicurezza. */
  async all(key: string, q: ListQuery, limit = 50000) {
    const def = this.def(key);
    const where = this.buildWhere(def, q, await this.scope(def));
    const sortField = q.sort && def.fields.some((f) => f.name === q.sort) ? q.sort : def.defaultSort.field;
    const rows = await this.delegate(def).findMany({ where, include: this.include(def), orderBy: [orderOf(def.model, sortField, q.dir ?? def.defaultSort.dir), { id: 'asc' }], take: limit });
    return rows.map((r: any) => this.hideSensitive(def, r));
  }

  async get(key: string, id: string) {
    const def = this.def(key);
    this.assert(def, 'view');
    const row = await this.findScoped(def, id);
    return this.decorate(def, row);
  }

  async findScoped(def: ResourceDef, id: string, include = true) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
    const row = await this.delegate(def).findFirst({ where: { AND: [{ id }, await this.scope(def)] }, include: include ? this.include(def) : undefined });
    if (!row) throw notFound(`${def.label} non trovato o non accessibile`);
    return row;
  }

  async options(key: string, term: string | undefined, params: Record<string, string>) {
    const def = this.def(key);
    const where: unknown[] = [await this.scope(def)];
    if (term?.trim()) where.push({ OR: def.searchFields.map((f) => ({ [f]: { contains: term.trim(), mode: 'insensitive' } })) });
    for (const [k, v] of Object.entries(params)) {
      if (v && def.fields.some((f) => f.name === k && (f.type === 'ref' || f.type === 'select'))) where.push({ [k]: v });
    }
    if (params.id) where.push({ id: params.id });
    const select: Record<string, boolean> = { id: true };
    for (const t of def.titleFields) select[t] = true;
    const rows = await this.delegate(def).findMany({ where: { AND: where }, select, orderBy: { [def.titleFields[0]]: 'asc' }, take: 50 });
    return rows;
  }

  /** Converte i valori validati nei tipi del database. */
  private toData(def: ResourceDef, input: Record<string, unknown>) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      const f = def.fields.find((x) => x.name === k);
      if (!f || v === undefined) continue;
      if (v === null) out[k] = null;
      else if (f.type === 'date') out[k] = toDate(String(v));
      else if (f.type === 'money' || f.type === 'number' || f.type === 'percent') out[k] = toDecimal(v as number);
      else if (f.type === 'integer') out[k] = Number(v);
      else out[k] = v;
    }
    return out;
  }

  private parse(def: ResourceDef, body: unknown, mode: 'create' | 'update') {
    const clean = { ...(body as Record<string, unknown>) };
    delete clean.version;
    for (const k of Object.keys(clean)) if (k.startsWith('_') || ['id', 'createdAt', 'updatedAt', 'tenantId', 'companyId', 'deletedAt', 'createdById', 'updatedById'].includes(k) || (typeof clean[k] === 'object' && clean[k] !== null)) delete clean[k];
    for (const f of def.fields) if (f.readOnly) delete clean[f.name];
    const r = resourceSchema(def, mode).safeParse(clean);
    if (!r.success) throw invalid('Controlla i dati inseriti', formatZodError(r.error, def));
    const data = r.data as Record<string, unknown>;
    if (!ctx().perms.has('people.sensitive.view')) {
      for (const f of def.fields) if (f.sensitive && data[f.name] !== undefined) throw forbidden(`Non hai i permessi per modificare il campo "${f.label}"`);
    }
    return data;
  }

  /** Verifica che i riferimenti esistano, siano della stessa azienda e coerenti tra loro (es. sottocommessa della commessa scelta). */
  private async checkRefs(def: ResourceDef, merged: Record<string, unknown>, changed: Record<string, unknown>) {
    const c = ctx();
    for (const f of def.fields) {
      if (f.type !== 'ref' || !f.ref) continue;
      const v = merged[f.name];
      if (!v || (changed[f.name] === undefined && !(f.dependsOn && changed[f.dependsOn.field] !== undefined))) continue;
      const target = RESOURCES[f.ref];
      const row = await (db() as any)[target.model].findFirst({ where: { id: v, companyId: c.companyId, deletedAt: null } });
      if (!row) throw invalid(`${f.label}: riferimento non valido`);
      if (f.dependsOn) {
        const parent = merged[f.dependsOn.field];
        if (parent && row[f.dependsOn.param] !== parent) throw invalid(`${f.label} non appartiene alla ${def.fields.find((x) => x.name === f.dependsOn!.field)?.label.toLowerCase() ?? 'selezione'} indicata`);
      }
      if (f.name === 'parentId' && v === merged.id) throw invalid('Un elemento non può essere padre di se stesso');
    }
    if (c.dataScope === 'assigned' && def.projectField && def.projectField !== 'id' && merged[def.projectField]) {
      const ids = await this.assignedProjectIds();
      if (!ids.includes(merged[def.projectField] as string)) throw forbidden('Puoi operare solo sulle commesse assegnate');
    }
  }

  private async autoCode(def: ResourceDef, data: Record<string, unknown>) {
    if (!def.autoCode || data[def.autoCode.field]) return;
    const c = ctx();
    const d = this.delegate(def);
    const year = new Date().getFullYear();
    const prefix = def.key === 'projects' ? `${def.autoCode.prefix}${year}-` : def.autoCode.prefix;
    const pad = def.key === 'projects' ? 3 : 4;
    let n = (await d.count({ where: { companyId: c.companyId, [def.autoCode.field]: { startsWith: prefix } } })) + 1;
    for (let i = 0; i < 1000; i++, n++) {
      const candidate = `${prefix}${String(n).padStart(pad, '0')}`;
      const exists = await d.findFirst({ where: { companyId: c.companyId, [def.autoCode.field]: candidate }, select: { id: true } });
      if (!exists) {
        data[def.autoCode.field] = candidate;
        return;
      }
    }
  }

  async create(key: string, body: unknown) {
    const def = this.def(key);
    this.assert(def, 'create');
    const c = ctx();
    const input = this.parse(def, body, 'create');
    for (const f of def.fields) if (input[f.name] === undefined && f.default !== undefined) input[f.name] = f.default;
    if (def.employeeField && def.employeeField !== 'id' && !c.perms.has('people.employee.view')) {
      if (!c.employeeId) throw forbidden('Il tuo utente non è collegato a una scheda dipendente');
      input[def.employeeField] = c.employeeId;
    }
    await this.checkRefs(def, input, input);
    const data = this.toData(def, input);
    await HOOKS[def.key]?.beforeSave?.({ def, data, existing: null, svc: this });
    await this.autoCode(def, data);
    const row = await this.delegate(def).create({
      data: { ...data, tenantId: c.tenantId, companyId: c.companyId, createdById: c.user.id, updatedById: c.user.id },
    });
    await this.audit.log('create', def.key, row.id, undefined, row);
    await HOOKS[def.key]?.afterSave?.({ def, row, existing: null, svc: this });
    await this.afterWrite(def);
    return this.get(key, row.id);
  }

  async update(key: string, id: string, body: any) {
    const def = this.def(key);
    this.assert(def, 'update');
    const existing = await this.findScoped(def, id, false);
    this.assertNotLocked(def, existing);
    const version = Number(body?.version);
    if (!Number.isInteger(version)) throw invalid('Versione del record mancante: ricarica la pagina');
    const input = this.parse(def, body, 'update');
    if (def.employeeField && def.employeeField !== 'id' && !ctx().perms.has('people.employee.view')) delete input[def.employeeField];
    await this.checkRefs(def, { ...existing, ...input }, input);
    const data = this.toData(def, input);
    await HOOKS[def.key]?.beforeSave?.({ def, data, existing, svc: this });
    const res = await this.delegate(def).updateMany({
      where: { id, version, companyId: ctx().companyId, deletedAt: null },
      data: { ...data, version: { increment: 1 }, updatedById: ctx().user.id },
    });
    if (res.count === 0) throw conflict('Il record è stato modificato da un altro utente nel frattempo. Ricarica la pagina per vedere la versione aggiornata.');
    const row = await this.delegate(def).findUnique({ where: { id } });
    await this.audit.log('update', def.key, id, existing, row);
    await HOOKS[def.key]?.afterSave?.({ def, row, existing, svc: this });
    await this.afterWrite(def);
    return this.get(key, id);
  }

  assertNotLocked(def: ResourceDef, row: any) {
    if (def.lockedWhen && def.lockedWhen.values.includes(row[def.lockedWhen.field])) {
      if (def.key === 'costs') throw new AppError('Questo costo è generato dalle ore approvate: per correggerlo intervieni sul timesheet.');
      throw new AppError(`${def.label} in stato "${def.fields.find((f) => f.name === def.lockedWhen!.field)?.options?.find((o) => o.value === row[def.lockedWhen!.field])?.label ?? row[def.lockedWhen.field]}": non è più modificabile.`);
    }
  }

  /** Cancellazione logica, bloccata se altri elementi attivi fanno riferimento al record. */
  async remove(key: string, id: string) {
    const def = this.def(key);
    this.assert(def, 'delete');
    const existing = await this.findScoped(def, id, false);
    this.assertNotLocked(def, existing);
    const blockers: string[] = [];
    for (const other of Object.values(RESOURCES)) {
      for (const f of other.fields) {
        if (f.type === 'ref' && f.ref === def.key) {
          const n = await (db() as any)[other.model].count({ where: { [f.name]: id, deletedAt: null } });
          if (n > 0) blockers.push(`${n} ${n === 1 ? other.label.toLowerCase() : other.labelPlural.toLowerCase()}`);
        }
      }
    }
    if (blockers.length) throw conflict(`Impossibile eliminare: ci sono elementi collegati (${[...new Set(blockers)].join(', ')}). Eliminali o scollegali prima.`);
    await HOOKS[def.key]?.beforeDelete?.({ def, row: existing, svc: this });
    await this.delegate(def).update({ where: { id }, data: { deletedAt: new Date(), updatedById: ctx().user.id, version: { increment: 1 } } });
    await this.audit.log('delete', def.key, id, existing, undefined);
    await this.afterWrite(def);
    return { ok: true };
  }

  async approve(key: string, ids: string[], reject = false) {
    const def = this.def(key);
    if (!def.approvable) throw invalid('Questo elemento non prevede approvazione');
    this.assert(def, 'approve');
    const a = def.approvable;
    if (reject && !a.rejectTo) throw invalid('Questo elemento non prevede il rifiuto');
    const done: string[] = [];
    for (const id of ids.slice(0, 500)) {
      const row = await this.findScoped(def, id, false);
      if (!a.from.includes(row[a.field])) throw invalid(`${def.label}: stato non approvabile`);
      const data: Record<string, unknown> = { [a.field]: reject ? a.rejectTo : a.to, version: { increment: 1 }, updatedById: ctx().user.id };
      if (a.atField) data[a.atField] = new Date();
      if (a.byField) data[a.byField] = ctx().user.id;
      const updated = await this.delegate(def).update({ where: { id }, data });
      await this.audit.log(reject ? 'reject' : 'approve', def.key, id, row, updated);
      if (!reject) await HOOKS[def.key]?.onApprove?.({ def, row: updated, existing: row, svc: this });
      done.push(id);
    }
    await this.afterWrite(def);
    return { ok: true, count: done.length };
  }

  private async afterWrite(def: ResourceDef) {
    if (DEADLINE_SOURCES.has(def.key)) await syncDeadlines(db() as any, ctx().tenantId, ctx().companyId);
  }

  fieldLabel(def: ResourceDef, f: FieldDef, row: any): string {
    const v = row[f.name];
    if (v == null || v === '') return '';
    if (f.type === 'ref' && f.ref) {
      const rel = row[relationName(f.name)];
      return rel ? RESOURCES[f.ref].titleFields.map((t) => rel[t]).filter((x) => x != null).map(String).join(' · ') : '';
    }
    if (f.type === 'select') return f.options?.find((o) => o.value === v)?.label ?? String(v);
    if (f.type === 'boolean') return v ? 'Sì' : 'No';
    if (f.type === 'date') return (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10).split('-').reverse().join('/');
    if (['money', 'number', 'percent'].includes(f.type)) return String(Number(v));
    return String(v);
  }
}
