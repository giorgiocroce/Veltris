import { Controller, Get, Param, Query } from '@nestjs/common';
import { ctx, db } from '../core/context';
import { Perm } from '../core/decorators';
import { ResourceService } from '../core/resource.service';
import { forbidden } from '../core/errors';

@Controller('people')
export class PeopleController {
  constructor(private resources: ResourceService) {}

  /** Scheda individuale del dipendente: ogni sezione è inclusa solo se l'utente ha il permesso corrispondente. */
  @Get('employees/:id/card')
  async card(@Param('id') id: string) {
    const c = ctx();
    const p = c.perms;
    if (!p.has('people.employee.view') && id !== c.employeeId) throw forbidden();
    const employee = await this.resources.get('employees', id);
    const sensitive = p.has('people.sensitive.view');
    const since90 = new Date(Date.now() - 90 * 86400000);
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const own = id === c.employeeId;
    const [contracts, assignments, training, fitness, ppe, leaves, attendance, hours, history, docs] = await Promise.all([
      p.has('people.contract.view') ? db().contract.findMany({ where: { employeeId: id, deletedAt: null }, include: { jobRole: { select: { name: true } } }, orderBy: { startDate: 'desc' } }) : null,
      p.has('people.assignment.view') || own ? db().siteAssignment.findMany({ where: { employeeId: id, deletedAt: null }, include: { site: { select: { code: true, name: true, project: { select: { id: true, code: true } } } } }, orderBy: { startDate: 'desc' } }) : null,
      p.has('safety.training.view') ? db().trainingRecord.findMany({ where: { employeeId: id, deletedAt: null }, include: { course: { select: { name: true, validityYears: true } } }, orderBy: { date: 'desc' } }) : null,
      p.has('safety.fitness.view') ? db().medicalFitness.findMany({ where: { employeeId: id, deletedAt: null }, orderBy: { visitDate: 'desc' } }) : null,
      p.has('safety.ppe.view') ? db().ppeDelivery.findMany({ where: { employeeId: id, deletedAt: null }, include: { ppeItem: { select: { name: true } } }, orderBy: { deliveredAt: 'desc' } }) : null,
      p.has('people.leave.view') ? db().leaveRequest.findMany({ where: { employeeId: id, deletedAt: null }, orderBy: { fromDate: 'desc' }, take: 20 }) : null,
      p.has('people.attendance.view') ? db().attendance.groupBy({ by: ['type'], where: { employeeId: id, deletedAt: null, date: { gte: monthStart } }, _sum: { ordinaryHours: true, overtimeHours: true }, _count: true }) : null,
      p.has('people.timesheet.view') ? db().timesheetEntry.groupBy({ by: ['projectId'], where: { employeeId: id, deletedAt: null, date: { gte: since90 } }, _sum: { hours: true } }) : null,
      p.has('core.audit.view') ? db().auditLog.findMany({ where: { entityType: 'employees', entityId: id }, orderBy: { createdAt: 'desc' }, take: 30 }) : null,
      p.has('core.document.view') ? db().document.findMany({ where: { deletedAt: null, links: { some: { entityType: 'employees', entityId: id } } }, orderBy: { createdAt: 'desc' } }) : null,
    ]);
    const projects = hours?.length ? await db().project.findMany({ where: { id: { in: hours.map((h) => h.projectId) } }, select: { id: true, code: true, name: true } }) : [];
    return {
      employee,
      contracts: contracts?.map((x) => (sensitive ? x : { ...x, hourlyCost: undefined })) ?? null,
      assignments, training, fitness, ppe, leaves,
      attendanceMonth: attendance?.map((a) => ({ type: a.type, days: a._count, ordinaryHours: Number(a._sum.ordinaryHours ?? 0), overtimeHours: Number(a._sum.overtimeHours ?? 0) })) ?? null,
      hoursByProject: hours?.map((h) => ({ project: projects.find((x) => x.id === h.projectId), hours: Number(h._sum.hours ?? 0) })) ?? null,
      history, documents: docs,
    };
  }

  /** Situazione del personale: organico, assenze, ore, contratti in scadenza. */
  @Get('overview')
  @Perm('people.employee.view')
  async overview(@Query('days') daysQ?: string) {
    const c = ctx();
    const days = Math.min(Number(daysQ) || 30, 365);
    const since = new Date(Date.now() - days * 86400000);
    const [byStatus, byDept, depts, att, ts, expiring, leavesPending] = await Promise.all([
      db().employee.groupBy({ by: ['status'], where: { companyId: c.companyId, deletedAt: null }, _count: true }),
      db().employee.groupBy({ by: ['departmentId'], where: { companyId: c.companyId, deletedAt: null, status: 'attivo' }, _count: true }),
      db().department.findMany({ where: { companyId: c.companyId, deletedAt: null } }),
      c.perms.has('people.attendance.view') ? db().attendance.groupBy({ by: ['type'], where: { companyId: c.companyId, deletedAt: null, date: { gte: since } }, _count: true, _sum: { ordinaryHours: true, overtimeHours: true } }) : null,
      c.perms.has('people.timesheet.view') ? db().timesheetEntry.groupBy({ by: ['status'], where: { companyId: c.companyId, deletedAt: null, date: { gte: since } }, _sum: { hours: true }, _count: true }) : null,
      c.perms.has('people.contract.view') ? db().contract.findMany({ where: { companyId: c.companyId, deletedAt: null, endDate: { gte: new Date(), lte: new Date(Date.now() + 60 * 86400000) }, employee: { status: 'attivo' } }, include: { employee: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { endDate: 'asc' } }) : null,
      c.perms.has('people.leave.view') ? db().leaveRequest.count({ where: { companyId: c.companyId, deletedAt: null, status: 'richiesta' } }) : null,
    ]);
    const workDays = att?.reduce((a, x) => a + x._count, 0) ?? 0;
    const absent = att?.filter((x) => x.type !== 'presenza').reduce((a, x) => a + x._count, 0) ?? 0;
    return {
      days,
      active: byStatus.find((x) => x.status === 'attivo')?._count ?? 0,
      ceased: byStatus.find((x) => x.status === 'cessato')?._count ?? 0,
      byDepartment: byDept.map((d) => ({ department: depts.find((x) => x.id === d.departmentId)?.name ?? 'Senza reparto', count: d._count })),
      attendance: att?.map((a) => ({ type: a.type, days: a._count, ordinaryHours: Number(a._sum.ordinaryHours ?? 0), overtimeHours: Number(a._sum.overtimeHours ?? 0) })) ?? null,
      absenceRate: workDays ? Math.round((absent / workDays) * 1000) / 10 : null,
      timesheets: ts?.map((t) => ({ status: t.status, entries: t._count, hours: Number(t._sum.hours ?? 0) })) ?? null,
      expiringContracts: expiring,
      leavesPending,
    };
  }
}
