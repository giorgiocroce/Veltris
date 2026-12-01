import { Controller, Get } from '@nestjs/common';
import { ctx, db } from '../core/context';
import { AnyPerm } from '../core/decorators';

@Controller('safety')
export class SafetyController {
  /** Indicatori di sicurezza e verifica di conformità del personale assegnato ai cantieri attivi. */
  @Get('overview')
  @AnyPerm('safety.training.view', 'safety.record.view', 'safety.document.view', 'safety.fitness.view')
  async overview() {
    const c = ctx();
    const p = c.perms;
    const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
    const in30 = new Date(today.getTime() + 30 * 86400000);
    const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
    const base = { companyId: c.companyId, deletedAt: null };
    const deadlines = await db().deadline.groupBy({ by: ['type'], where: { companyId: c.companyId, module: 'safety', status: 'open', dueDate: { lte: in30 } }, _count: true });
    const overdue = await db().deadline.groupBy({ by: ['type'], where: { companyId: c.companyId, module: 'safety', status: 'open', dueDate: { lt: today } }, _count: true });
    const records = p.has('safety.record.view')
      ? await db().safetyRecord.groupBy({ by: ['type', 'status'], where: { ...base, date: { gte: yearStart } }, _count: true, _sum: { daysLost: true } })
      : null;
    const openRecords = p.has('safety.record.view') ? await db().safetyRecord.count({ where: { ...base, status: { not: 'chiusa' } } }) : null;
    const docs = p.has('safety.document.view') ? await db().safetyDocument.groupBy({ by: ['type', 'status'], where: base, _count: true }) : null;
    // Ore lavorate da inizio anno (presenze) per l'indice di frequenza
    const hours = await db().attendance.aggregate({ where: { ...base, date: { gte: yearStart }, type: 'presenza' }, _sum: { ordinaryHours: true, overtimeHours: true } });
    const worked = Number(hours._sum.ordinaryHours ?? 0) + Number(hours._sum.overtimeHours ?? 0);
    const injuries = records?.filter((r) => r.type === 'incidente').reduce((a, r) => a + r._count, 0) ?? 0;
    const daysLost = records?.filter((r) => r.type === 'incidente').reduce((a, r) => a + Number(r._sum.daysLost ?? 0), 0) ?? 0;

    // Conformità: personale assegnato a cantieri attivi con formazione o idoneità non in regola
    let compliance: { employeeId: string; name: string; site: string; problems: string[] }[] | null = null;
    if (p.has('safety.training.view') || p.has('safety.fitness.view')) {
      const assignments = await db().siteAssignment.findMany({
        where: { ...base, OR: [{ endDate: null }, { endDate: { gte: today } }], site: { status: 'attivo', deletedAt: null }, employee: { status: 'attivo', deletedAt: null } },
        include: { employee: { select: { id: true, firstName: true, lastName: true } }, site: { select: { code: true, name: true } } },
      });
      const empIds = [...new Set(assignments.map((a) => a.employeeId))];
      const [training, fitness] = await Promise.all([
        db().trainingRecord.findMany({ where: { employeeId: { in: empIds }, deletedAt: null }, include: { course: { select: { name: true } } }, orderBy: { date: 'desc' } }),
        db().medicalFitness.findMany({ where: { employeeId: { in: empIds }, deletedAt: null }, orderBy: { visitDate: 'desc' } }),
      ]);
      compliance = [];
      for (const a of assignments) {
        const problems: string[] = [];
        const latestByCourse = new Map<string, (typeof training)[number]>();
        for (const t of training.filter((t) => t.employeeId === a.employeeId)) if (!latestByCourse.has(t.courseId)) latestByCourse.set(t.courseId, t);
        for (const t of latestByCourse.values()) if (t.expiresAt && t.expiresAt < today) problems.push(`${t.course.name} scaduto`);
        const f = fitness.find((x) => x.employeeId === a.employeeId);
        if (!f) problems.push('idoneità non registrata');
        else if (f.judgement.startsWith('non_idoneo')) problems.push('non idoneo');
        else if (f.nextVisitDate && f.nextVisitDate < today) problems.push('visita medica scaduta');
        if (problems.length) compliance.push({ employeeId: a.employeeId, name: `${a.employee.lastName} ${a.employee.firstName}`, site: `${a.site.code} ${a.site.name}`, problems });
      }
    }
    return {
      deadlines30: Object.fromEntries(deadlines.map((d) => [d.type, d._count])),
      overdue: Object.fromEntries(overdue.map((d) => [d.type, d._count])),
      records: records?.map((r) => ({ type: r.type, status: r.status, count: r._count, daysLost: Number(r._sum.daysLost ?? 0) })) ?? null,
      openRecords,
      documents: docs?.map((d) => ({ type: d.type, status: d.status, count: d._count })) ?? null,
      hoursWorkedYtd: worked,
      injuriesYtd: injuries,
      daysLostYtd: daysLost,
      // Indice di frequenza = infortuni × 1.000.000 / ore lavorate; indice di gravità = giorni persi × 1.000 / ore lavorate
      frequencyIndex: worked > 0 ? Math.round(((injuries * 1_000_000) / worked) * 100) / 100 : null,
      severityIndex: worked > 0 ? Math.round(((daysLost * 1000) / worked) * 100) / 100 : null,
      compliance,
    };
  }
}
