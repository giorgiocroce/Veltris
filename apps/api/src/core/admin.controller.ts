import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, StreamableFile } from '@nestjs/common';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { PERMISSIONS, PERMISSION_RESOURCES, MODULES, ACTIONS, DEFAULT_ROLES } from '@veltris/shared';
import { ctx, db } from './context';
import { AuditService } from './audit.service';
import { Perm, AnyPerm } from './decorators';
import { AppError, conflict, invalid, notFound } from './errors';
import { ExportService } from './export.service';
import { fileHeaders, MIME } from './query';

const parse = <T>(schema: z.ZodType<T>, body: unknown): T => {
  const r = schema.safeParse(body);
  if (!r.success) throw invalid(r.error.issues.map((i) => i.message).join('; '));
  return r.data;
};

const tempPassword = () => `Vt-${randomBytes(6).toString('base64url')}9a`;

@Controller('admin')
export class AdminController {
  constructor(private audit: AuditService, private exporter: ExportService) {}

  // ───────── Utenti ─────────
  @Get('users')
  @Perm('core.user.view')
  async users() {
    const c = ctx();
    const users = await db().user.findMany({
      where: { tenantId: c.tenantId, deletedAt: null },
      include: { memberships: { include: { company: { select: { id: true, name: true } }, role: { select: { id: true, name: true, key: true } } } }, employee: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return users.map((u) => ({
      id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, status: u.status, mfaEnabled: u.mfaEnabled, lastLoginAt: u.lastLoginAt, version: u.version,
      employee: u.employee, memberships: u.memberships.map((m) => ({ id: m.id, company: m.company, role: m.role, dataScope: m.dataScope })),
    }));
  }

  @Post('users')
  @Perm('core.user.create')
  async createUser(@Body() body: unknown) {
    const c = ctx();
    const d = parse(z.object({ email: z.string().email('Email non valida'), firstName: z.string().min(1, 'Nome obbligatorio'), lastName: z.string().min(1, 'Cognome obbligatorio'), roleId: z.string().uuid('Seleziona un ruolo'), dataScope: z.enum(['all', 'assigned']).default('all'), employeeId: z.string().uuid().nullish() }), body);
    const role = await db().role.findFirst({ where: { id: d.roleId, tenantId: c.tenantId } });
    if (!role) throw invalid('Ruolo non valido');
    const exists = await db().user.findFirst({ where: { email: d.email.toLowerCase() } });
    if (exists) throw conflict('Esiste già un utente con questa email');
    const password = tempPassword();
    const user = await db().user.create({
      data: { tenantId: c.tenantId, email: d.email.toLowerCase(), firstName: d.firstName, lastName: d.lastName, passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true },
    });
    await db().membership.create({ data: { tenantId: c.tenantId, userId: user.id, companyId: c.companyId, roleId: role.id, dataScope: d.dataScope } });
    if (d.employeeId) {
      const emp = await db().employee.findFirst({ where: { id: d.employeeId, companyId: c.companyId } });
      if (!emp) throw invalid('Dipendente non valido');
      if (emp.userId) throw conflict('Il dipendente è già collegato a un altro utente');
      await db().employee.update({ where: { id: emp.id }, data: { userId: user.id } });
    }
    await this.audit.log('create', 'users', user.id, undefined, { email: user.email, role: role.name });
    return { id: user.id, temporaryPassword: password };
  }

  @Patch('users/:id')
  @Perm('core.user.update')
  async updateUser(@Param('id') id: string, @Body() body: unknown) {
    const c = ctx();
    const d = parse(z.object({ firstName: z.string().min(1).optional(), lastName: z.string().min(1).optional(), status: z.enum(['active', 'disabled']).optional() }), body);
    const u = await db().user.findFirst({ where: { id, tenantId: c.tenantId, deletedAt: null } });
    if (!u) throw notFound('Utente non trovato');
    if (id === c.user.id && d.status === 'disabled') throw invalid('Non puoi disattivare il tuo utente');
    const updated = await db().user.update({ where: { id }, data: { ...d, version: { increment: 1 } } });
    await this.audit.log('update', 'users', id, u, updated);
    return { ok: true };
  }

  @Post('users/:id/reset-password')
  @Perm('core.user.update')
  async resetPassword(@Param('id') id: string) {
    const c = ctx();
    const u = await db().user.findFirst({ where: { id, tenantId: c.tenantId, deletedAt: null } });
    if (!u) throw notFound('Utente non trovato');
    const password = tempPassword();
    await db().user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true, failedLogins: 0, lockedUntil: null } });
    await this.audit.log('password_reset', 'users', id);
    return { temporaryPassword: password };
  }

  @Post('users/:id/memberships')
  @Perm('core.user.update')
  async setMembership(@Param('id') id: string, @Body() body: unknown) {
    const c = ctx();
    const d = parse(z.object({ companyId: z.string().uuid(), roleId: z.string().uuid(), dataScope: z.enum(['all', 'assigned']).default('all') }), body);
    const [u, role, company] = await Promise.all([
      db().user.findFirst({ where: { id, tenantId: c.tenantId, deletedAt: null } }),
      db().role.findFirst({ where: { id: d.roleId, tenantId: c.tenantId } }),
      db().company.findFirst({ where: { id: d.companyId, tenantId: c.tenantId, deletedAt: null } }),
    ]);
    if (!u || !role || !company) throw invalid('Dati non validi');
    const m = await db().membership.upsert({
      where: { userId_companyId: { userId: id, companyId: d.companyId } },
      update: { roleId: role.id, dataScope: d.dataScope },
      create: { tenantId: c.tenantId, userId: id, companyId: d.companyId, roleId: role.id, dataScope: d.dataScope },
    });
    await this.audit.log('membership_set', 'users', id, undefined, { company: company.name, role: role.name, dataScope: d.dataScope });
    return m;
  }

  @Delete('memberships/:id')
  @Perm('core.user.update')
  async removeMembership(@Param('id') id: string) {
    const c = ctx();
    const m = await db().membership.findFirst({ where: { id, tenantId: c.tenantId } });
    if (!m) throw notFound();
    if (m.userId === c.user.id && m.companyId === c.companyId) throw invalid("Non puoi rimuovere il tuo accesso all'azienda corrente");
    await db().membership.delete({ where: { id } });
    await this.audit.log('membership_removed', 'users', m.userId, m, undefined);
    return { ok: true };
  }

  // ───────── Ruoli e permessi ─────────
  @Get('permissions')
  @AnyPerm('core.role.view', 'core.user.view')
  catalog() {
    return { modules: MODULES, actions: ACTIONS, resources: PERMISSION_RESOURCES, permissions: PERMISSIONS };
  }

  @Get('roles')
  @AnyPerm('core.role.view', 'core.user.view')
  async roles() {
    const roles = await db().role.findMany({ where: { tenantId: ctx().tenantId }, include: { permissions: true, _count: { select: { memberships: true } } }, orderBy: [{ isSystem: 'desc' }, { name: 'asc' }] });
    return roles.map((r) => ({ id: r.id, key: r.key, name: r.name, description: r.description, isSystem: r.isSystem, version: r.version, users: r._count.memberships, permissions: r.permissions.map((p) => p.permissionCode) }));
  }

  @Post('roles')
  @Perm('core.role.create')
  async createRole(@Body() body: unknown) {
    const c = ctx();
    const d = parse(z.object({ name: z.string().min(2, 'Nome obbligatorio'), description: z.string().optional(), permissions: z.array(z.string()).default([]), copyFrom: z.string().uuid().optional() }), body);
    let perms: string[] = d.permissions ?? [];
    if (d.copyFrom) {
      const src = await db().role.findFirst({ where: { id: d.copyFrom, tenantId: c.tenantId }, include: { permissions: true } });
      if (src) perms = src.permissions.map((p) => p.permissionCode);
    }
    const valid = new Set(PERMISSIONS.map((p) => p.code));
    const key = `custom_${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30)}_${randomBytes(2).toString('hex')}`;
    const role = await db().role.create({ data: { tenantId: c.tenantId, key, name: d.name, description: d.description } });
    await db().rolePermission.createMany({ data: perms.filter((p) => valid.has(p)).map((p) => ({ roleId: role.id, permissionCode: p, tenantId: c.tenantId })) });
    await this.audit.log('create', 'roles', role.id, undefined, { name: role.name, permissions: perms.length });
    return role;
  }

  @Patch('roles/:id')
  @Perm('core.role.update')
  async updateRole(@Param('id') id: string, @Body() body: unknown) {
    const c = ctx();
    const d = parse(z.object({ name: z.string().min(2).optional(), description: z.string().nullish(), permissions: z.array(z.string()).optional(), version: z.number().int() }), body);
    const role = await db().role.findFirst({ where: { id, tenantId: c.tenantId }, include: { permissions: true } });
    if (!role) throw notFound('Ruolo non trovato');
    if (role.version !== d.version) throw conflict('Il ruolo è stato modificato da un altro utente: ricarica la pagina');
    if (role.key === 'company_admin' && d.permissions) throw new AppError('I permessi del Company Admin non sono modificabili: garantiscono che qualcuno possa sempre amministrare l’azienda.');
    await db().role.update({ where: { id }, data: { name: d.name, description: d.description ?? undefined, version: { increment: 1 } } });
    if (d.permissions) {
      const valid = new Set(PERMISSIONS.map((p) => p.code));
      await db().rolePermission.deleteMany({ where: { roleId: id } });
      await db().rolePermission.createMany({ data: d.permissions.filter((p) => valid.has(p)).map((p) => ({ roleId: id, permissionCode: p, tenantId: c.tenantId })) });
    }
    await this.audit.log('update', 'roles', id, { permissions: role.permissions.map((p) => p.permissionCode).sort().join(', ') }, { permissions: d.permissions?.slice().sort().join(', ') });
    return { ok: true };
  }

  @Post('roles/:id/reset')
  @Perm('core.role.update')
  async resetRole(@Param('id') id: string) {
    const c = ctx();
    const role = await db().role.findFirst({ where: { id, tenantId: c.tenantId } });
    const def = DEFAULT_ROLES.find((r) => r.key === role?.key);
    if (!role || !def) throw invalid('Solo i ruoli standard possono essere ripristinati');
    await db().rolePermission.deleteMany({ where: { roleId: id } });
    await db().rolePermission.createMany({ data: def.permissions.map((p) => ({ roleId: id, permissionCode: p, tenantId: c.tenantId })) });
    await db().role.update({ where: { id }, data: { version: { increment: 1 } } });
    await this.audit.log('role_reset', 'roles', id);
    return { ok: true };
  }

  @Delete('roles/:id')
  @Perm('core.role.delete')
  async deleteRole(@Param('id') id: string) {
    const c = ctx();
    const role = await db().role.findFirst({ where: { id, tenantId: c.tenantId }, include: { _count: { select: { memberships: true } } } });
    if (!role) throw notFound('Ruolo non trovato');
    if (role.isSystem) throw invalid('I ruoli standard non possono essere eliminati');
    if (role._count.memberships) throw conflict('Il ruolo è assegnato ad alcuni utenti: riassegnali prima di eliminarlo');
    await db().role.delete({ where: { id } });
    await this.audit.log('delete', 'roles', id, { name: role.name }, undefined);
    return { ok: true };
  }

  // ───────── Aziende ─────────
  @Get('companies')
  @Perm('core.company.view')
  companies() {
    return db().company.findMany({ where: { tenantId: ctx().tenantId, deletedAt: null }, orderBy: { name: 'asc' } });
  }

  @Post('companies')
  @Perm('core.company.create')
  async createCompany(@Body() body: unknown) {
    const c = ctx();
    const d = parse(companySchema, body);
    const company = await db().company.create({ data: { ...d, tenantId: c.tenantId, createdById: c.user.id } });
    // Chi crea l'azienda ne diventa Company Admin
    const adminRole = await db().role.findFirstOrThrow({ where: { tenantId: c.tenantId, key: 'company_admin' } });
    await db().membership.create({ data: { tenantId: c.tenantId, userId: c.user.id, companyId: company.id, roleId: adminRole.id } });
    // Categorie di base, per poter lavorare subito
    await db().costCategory.createMany({ data: [['MAT', 'Materiali', 'materiali'], ['MAN', 'Manodopera', 'manodopera'], ['NOL', 'Noli', 'noli'], ['SUB', 'Subappalti', 'subappalti'], ['SER', 'Servizi', 'servizi'], ['GEN', 'Spese generali', 'generali']].map(([code, name, kind]) => ({ tenantId: c.tenantId, companyId: company.id, code, name, kind })) });
    await db().revenueCategory.createMany({ data: [['LAV', 'Lavori'], ['VAR', 'Varianti'], ['ALT', 'Altri ricavi']].map(([code, name]) => ({ tenantId: c.tenantId, companyId: company.id, code, name })) });
    await this.audit.log('create', 'companies', company.id, undefined, company);
    return company;
  }

  @Patch('companies/:id')
  @Perm('core.company.update')
  async updateCompany(@Param('id') id: string, @Body() body: any) {
    const c = ctx();
    const d = parse(companySchema.partial(), { ...body, version: undefined, id: undefined, tenantId: undefined, createdAt: undefined, updatedAt: undefined, deletedAt: undefined, createdById: undefined, updatedById: undefined });
    const existing = await db().company.findFirst({ where: { id, tenantId: c.tenantId, deletedAt: null } });
    if (!existing) throw notFound('Azienda non trovata');
    const r = await db().company.updateMany({ where: { id, version: Number(body?.version) }, data: { ...d, version: { increment: 1 }, updatedById: c.user.id } });
    if (!r.count) throw conflict('Dati modificati da un altro utente: ricarica la pagina');
    const updated = await db().company.findUnique({ where: { id } });
    await this.audit.log('update', 'companies', id, existing, updated);
    return updated;
  }

  // ───────── Audit log ─────────
  @Get('audit')
  @Perm('core.audit.view')
  async auditLog(@Query() q: Record<string, string>) {
    const where = this.auditWhere(q);
    const pageSize = Math.min(Number(q.pageSize) || 50, 200);
    const page = Math.max(Number(q.page) || 1, 1);
    const [items, total] = await Promise.all([
      db().auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      db().auditLog.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  @Get('audit/export')
  @Perm('core.audit.export')
  async auditExport(@Query() q: Record<string, string>, @Res({ passthrough: true }) res: any) {
    const rows = await db().auditLog.findMany({ where: this.auditWhere(q), orderBy: { createdAt: 'desc' }, take: 50000 });
    const flat = rows.map((r) => ({ when: r.createdAt.toLocaleString('it-IT', { timeZone: 'Europe/Rome' }), user: r.userEmail, action: r.action, entity: r.entityType, id: r.entityId, ip: r.ip, before: r.before ? JSON.stringify(r.before) : '', after: r.after ? JSON.stringify(r.after) : '' }));
    await this.audit.log('export', 'audit', null, undefined, { rows: rows.length });
    const buf = await this.exporter.xlsx('Audit log', [
      { header: 'Data e ora', key: 'when', width: 20 }, { header: 'Utente', key: 'user', width: 30 }, { header: 'Azione', key: 'action', width: 14 },
      { header: 'Entità', key: 'entity', width: 18 }, { header: 'ID', key: 'id', width: 38 }, { header: 'IP', key: 'ip', width: 16 },
      { header: 'Prima', key: 'before', width: 60 }, { header: 'Dopo', key: 'after', width: 60 },
    ], flat);
    fileHeaders(res, `audit-log-${new Date().toISOString().slice(0, 10)}.xlsx`, MIME.xlsx);
    return new StreamableFile(buf);
  }

  private auditWhere(q: Record<string, string>) {
    const c = ctx();
    const and: object[] = [{ tenantId: c.tenantId }, { OR: [{ companyId: c.companyId }, { companyId: null }] }];
    if (q.action) and.push({ action: q.action });
    if (q.entityType) and.push({ entityType: q.entityType });
    if (q.entityId) and.push({ entityId: q.entityId });
    if (q.user) and.push({ userEmail: { contains: q.user, mode: 'insensitive' } });
    if (q.from) and.push({ createdAt: { gte: new Date(`${q.from}T00:00:00Z`) } });
    if (q.to) and.push({ createdAt: { lte: new Date(`${q.to}T23:59:59Z`) } });
    return { AND: and };
  }
}

const companySchema = z.object({
  name: z.string().min(2, 'Ragione sociale obbligatoria'),
  vatNumber: z.string().max(20).nullish(),
  taxCode: z.string().max(20).nullish(),
  address: z.string().nullish(),
  city: z.string().nullish(),
  province: z.string().max(4).nullish(),
  zip: z.string().max(10).nullish(),
  email: z.string().email('Email non valida').nullish().or(z.literal('')),
  phone: z.string().nullish(),
});
