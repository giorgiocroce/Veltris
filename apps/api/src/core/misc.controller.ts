import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { syncDeadlines } from '@veltris/db';
import { ctx, db } from './context';
import { Public, NoTx } from './decorators';
import { invalid, notFound } from './errors';
import { ResourceService } from './resource.service';

const MODULE_PERMS: Record<string, string[]> = {
  people: ['people.contract.view', 'people.employee.view'],
  safety: ['safety.training.view', 'safety.fitness.view', 'safety.ppe.view', 'safety.document.view', 'safety.record.view'],
  operations: ['operations.task.view', 'operations.issue.view'],
  core: ['core.document.view', 'core.supplier.view'],
};

@Controller()
export class MiscController {
  constructor(private resources: ResourceService) {}

  @Public()
  @NoTx()
  @Get('health')
  health() {
    return { status: 'ok', service: 'veltris-api', time: new Date().toISOString() };
  }

  // ───────── Notifiche ─────────
  @Get('notifications')
  async notifications(@Query('all') all?: string) {
    const c = ctx();
    const where = { userId: c.user.id, OR: [{ companyId: c.companyId }, { companyId: null }], ...(all ? {} : {}) };
    const [items, unread] = await Promise.all([
      db().notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: all ? 200 : 30 }),
      db().notification.count({ where: { ...where, readAt: null } }),
    ]);
    return { items, unread };
  }

  @Post('notifications/read-all')
  async readAll() {
    const c = ctx();
    await db().notification.updateMany({ where: { userId: c.user.id, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  }

  @Post('notifications/:id/read')
  async read(@Param('id') id: string) {
    await db().notification.updateMany({ where: { id, userId: ctx().user.id }, data: { readAt: new Date() } });
    return { ok: true };
  }

  // ───────── Scadenze ─────────
  @Get('deadlines')
  async deadlines(@Query() q: Record<string, string>) {
    const c = ctx();
    const allowed = Object.entries(MODULE_PERMS).filter(([, perms]) => perms.some((p) => c.perms.has(p))).map(([m]) => m);
    const and: object[] = [{ companyId: c.companyId }, { module: { in: q.module ? allowed.filter((m) => m === q.module) : allowed } }];
    and.push({ status: q.status || 'open' });
    if (q.within) and.push({ dueDate: { lte: new Date(Date.now() + Number(q.within) * 86400000) } });
    if (q.type) and.push({ type: q.type });
    // Il personale vede solo le proprie scadenze
    if (!c.perms.has('people.employee.view') && c.employeeId) and.push({ link: { contains: c.employeeId } });
    const items = await db().deadline.findMany({ where: { AND: and }, orderBy: { dueDate: 'asc' }, take: Math.min(Number(q.limit) || 200, 1000) });
    const today = new Date(new Date().toISOString().slice(0, 10));
    return items.map((d) => ({ ...d, daysLeft: Math.round((d.dueDate.getTime() - today.getTime()) / 86400000) }));
  }

  @Post('deadlines/sync')
  async syncDeadlines() {
    const c = ctx();
    return syncDeadlines(db() as any, c.tenantId, c.companyId);
  }

  @Post('deadlines/:id/dismiss')
  async dismiss(@Param('id') id: string) {
    const c = ctx();
    const d = await db().deadline.findFirst({ where: { id, companyId: c.companyId } });
    if (!d) throw notFound();
    await db().deadline.update({ where: { id }, data: { status: 'dismissed' } });
    return { ok: true };
  }

  // ───────── Ricerca globale ─────────
  @Get('search')
  async search(@Query('q') q: string) {
    const term = (q ?? '').trim();
    if (term.length < 2) return [];
    const groups: { key: string; label: string; items: { id: string; title: string; subtitle?: string; href: string }[] }[] = [];
    const run = async (key: string, label: string, href: (r: any) => string, subtitle?: (r: any) => string) => {
      const def = this.resources.def(key);
      if (!this.resources.can(def, 'view')) return;
      const where = { AND: [await this.resources.scope(def), { OR: def.searchFields.map((f) => ({ [f]: { contains: term, mode: 'insensitive' } })) }] };
      const rows = await (db() as any)[def.model].findMany({ where, take: 6, orderBy: { [def.titleFields[0]]: 'asc' } });
      if (rows.length) groups.push({ key, label, items: rows.map((r: any) => ({ id: r.id, title: def.titleFields.map((t) => r[t]).join(' · '), subtitle: subtitle?.(r), href: href(r) })) });
    };
    await run('projects', 'Commesse', (r) => `/operations/commesse/${r.id}`, (r) => r.status);
    await run('sites', 'Cantieri', () => `/operations/cantieri`, (r) => r.city);
    await run('customers', 'Clienti', () => `/anagrafiche/clienti`, (r) => r.vatNumber);
    await run('suppliers', 'Fornitori', () => `/anagrafiche/fornitori`, (r) => r.category);
    await run('employees', 'Dipendenti', (r) => `/people/dipendenti/${r.id}`, (r) => r.code);
    await run('costs', 'Costi', () => `/finance/costi`, (r) => `${Number(r.amount).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`);
    if (ctx().perms.has('core.document.view')) {
      const docs = await db().document.findMany({ where: { companyId: ctx().companyId, deletedAt: null, name: { contains: term, mode: 'insensitive' } }, take: 6 });
      if (docs.length) groups.push({ key: 'documents', label: 'Documenti', items: docs.map((d) => ({ id: d.id, title: d.name, subtitle: d.category, href: `/documenti?id=${d.id}` })) });
    }
    return groups;
  }

  // ───────── Layout dashboard personale ─────────
  @Get('dashboard/layout')
  async layout() {
    return (await db().dashboardLayout.findUnique({ where: { userId: ctx().user.id } }))?.widgets ?? null;
  }

  @Put('dashboard/layout')
  async saveLayout(@Body() body: { widgets?: unknown }) {
    const c = ctx();
    if (!Array.isArray(body?.widgets) || body.widgets.length > 50 || !body.widgets.every((w) => typeof w === 'string')) throw invalid('Layout non valido');
    await db().dashboardLayout.upsert({ where: { userId: c.user.id }, update: { widgets: body.widgets }, create: { tenantId: c.tenantId, userId: c.user.id, widgets: body.widgets } });
    return { ok: true };
  }
}
