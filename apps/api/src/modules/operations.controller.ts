import { Controller, Get, Param, Query } from '@nestjs/common';
import { ctx, db } from '../core/context';
import { Perm } from '../core/decorators';
import { ResourceService } from '../core/resource.service';
import { AnalyticsService } from './analytics.service';

@Controller('operations')
export class OperationsController {
  constructor(private analytics: AnalyticsService, private resources: ResourceService) {}

  /** Scheda commessa: anagrafica, economia (budget vs consuntivo), avanzamento, attività, problematiche, personale. */
  @Get('projects/:id/summary')
  @Perm('operations.project.view')
  async summary(@Param('id') id: string) {
    const def = this.resources.def('projects');
    const project = await this.resources.get('projects', id);
    const p = ctx().perms;
    const canFinance = p.has('finance.analysis.view') || p.has('finance.budget.view');
    const [sites, tasks, issues, sal, hours, safety] = await Promise.all([
      db().constructionSite.findMany({ where: { projectId: id, deletedAt: null }, include: { manager: { select: { firstName: true, lastName: true } }, _count: { select: { assignments: { where: { deletedAt: null, OR: [{ endDate: null }, { endDate: { gte: new Date() } }] } } } } } }),
      db().task.groupBy({ by: ['status'], where: { projectId: id, deletedAt: null }, _count: true }),
      db().issue.groupBy({ by: ['status'], where: { projectId: id, deletedAt: null }, _count: true }),
      db().workProgress.findMany({ where: { projectId: id, deletedAt: null }, orderBy: { number: 'asc' }, select: { number: true, date: true, percent: true, amount: true, status: true } }),
      p.has('people.timesheet.view') ? db().timesheetEntry.aggregate({ where: { projectId: id, deletedAt: null }, _sum: { hours: true } }) : null,
      p.has('safety.record.view') ? db().safetyRecord.groupBy({ by: ['type'], where: { projectId: id, deletedAt: null }, _count: true }) : null,
    ]);
    let economics = null;
    if (canFinance) {
      const [rows, categories, monthly] = await Promise.all([
        this.analytics.byProject({ projectId: id }),
        this.analytics.byCategory({ projectId: id }),
        this.analytics.monthly({ projectId: id }),
      ]);
      economics = { ...rows[0], categories, monthly };
    }
    void def;
    return {
      project,
      sites,
      tasks: Object.fromEntries(tasks.map((t) => [t.status, t._count])),
      issues: Object.fromEntries(issues.map((t) => [t.status, t._count])),
      sal: sal.map((s) => ({ ...s, percent: Number(s.percent), amount: Number(s.amount) })),
      hours: hours ? Number(hours._sum.hours ?? 0) : null,
      safety: safety ? Object.fromEntries(safety.map((t) => [t.type, t._count])) : null,
      economics,
    };
  }

  /** Pianificazione: attività su linea temporale per tutte le commesse visibili. */
  @Get('planning')
  @Perm('operations.task.view')
  async planning(@Query('projectId') projectId?: string) {
    const scope = await this.resources.scope(this.resources.def('tasks'));
    const tasks = await db().task.findMany({
      where: { AND: [scope, projectId ? { projectId } : {}, { startDate: { not: null } }, { endDate: { not: null } }, { project: { status: { in: ['aperta', 'sospesa', 'offerta'] } } }] },
      include: { project: { select: { code: true, name: true } }, assignee: { select: { firstName: true, lastName: true } } },
      orderBy: [{ projectId: 'asc' }, { startDate: 'asc' }],
      take: 500,
    });
    return tasks;
  }
}
