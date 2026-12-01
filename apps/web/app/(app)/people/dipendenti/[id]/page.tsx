'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { OPTIONS, RESOURCES, ResourceKey, fmtDate, fmtNum } from '@veltris/shared';
import { api } from '@/lib/api';
import { useCan, useSession } from '@/lib/session';
import { ATTENDANCE_TYPES, optMap } from '@/lib/labels';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, statusTone, Tabs } from '@/components/ui';
import { HistoryPanel, RecordModal, ResourcePage, renderCell } from '@/components/resource';
import { DocumentsPanel } from '@/components/documents';

const JUDGEMENT = optMap(OPTIONS.fitnessJudgement);
type Tab = 'summary' | 'contracts' | 'assignments' | 'trainingRecords' | 'medicalFitness' | 'ppeDeliveries' | 'leaves' | 'attendance' | 'timesheets' | 'docs' | 'history';

export default function EmployeeCard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const me = useSession();
  const [tab, setTab] = useState<Tab>('summary');
  const [edit, setEdit] = useState(false);
  const q = useQuery({ queryKey: ['employee-card', id], queryFn: () => api.get(`/people/employees/${id}/card`) });
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <ErrorBox error={q.error} />;
  const d = q.data;
  const e = d.employee;
  const show = (k: ResourceKey) => can(`${RESOURCES[k].module}.${RESOURCES[k].perm}.view`) || (me.employeeId === id && ['leaves', 'timesheets', 'attendance', 'assignments'].includes(k));
  const fixed = { employeeId: id };
  const latestFitness = d.fitness?.[0];
  const expiredTraining = (d.training ?? []).filter((t: any) => t.expiresAt && Date.parse(t.expiresAt) < Date.now());
  const sensitiveOk = can('people.sensitive.view');

  return (
    <>
      <PageHeader
        breadcrumb={can('people.employee.view') ? <Link href="/people/dipendenti" className="hover:text-electric">Dipendenti</Link> : 'La mia scheda'}
        title={
          <span className="flex items-center gap-3">
            {e.lastName} {e.firstName} <Badge tone={statusTone(e.status)}>{e.status}</Badge>
          </span>
        }
        subtitle={[e.code && `Matricola ${e.code}`, e.qualification, e.department?.name, e.hireDate && `in servizio dal ${fmtDate(e.hireDate)}`].filter(Boolean).join(' · ')}
        actions={can('people.employee.update') && <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>Modifica</Button>}
      />
      <div className="mb-4">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'summary', label: 'Riepilogo' },
            { key: 'contracts', label: 'Contratti', hidden: !show('contracts') },
            { key: 'assignments', label: 'Cantieri', hidden: !show('assignments') },
            { key: 'trainingRecords', label: 'Formazione', hidden: !show('trainingRecords') },
            { key: 'medicalFitness', label: 'Idoneità', hidden: !show('medicalFitness') },
            { key: 'ppeDeliveries', label: 'DPI', hidden: !show('ppeDeliveries') },
            { key: 'leaves', label: 'Ferie e permessi', hidden: !show('leaves') },
            { key: 'attendance', label: 'Presenze', hidden: !show('attendance') },
            { key: 'timesheets', label: 'Ore', hidden: !show('timesheets') },
            { key: 'docs', label: 'Documenti', hidden: !can('core.document.view') },
            { key: 'history', label: 'Cronologia', hidden: !can('core.audit.view') },
          ]}
        />
      </div>
      {tab === 'summary' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card title="Anagrafica">
            <dl className="space-y-2 text-sm">
              {RESOURCES.employees.fields
                .filter((f) => (!f.sensitive || sensitiveOk) && !['lastName', 'firstName'].includes(f.name))
                .map((f) => (
                  <div key={f.name} className="flex justify-between gap-3">
                    <dt className="text-slate-500">{f.label}</dt>
                    <dd className="text-right text-slate-800">{renderCell(f, e)}</dd>
                  </div>
                ))}
            </dl>
          </Card>
          <Card title="Conformità sicurezza">
            <div className="space-y-3 text-sm">
              {d.fitness !== null && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Idoneità</span>
                  {latestFitness ? (
                    <span className="text-right">
                      <Badge tone={statusTone(latestFitness.judgement)}>{JUDGEMENT[latestFitness.judgement] ?? latestFitness.judgement}</Badge>
                      <div className="text-xs text-slate-500">prossima visita {fmtDate(latestFitness.nextVisitDate)}</div>
                    </span>
                  ) : (
                    <Badge tone="red">non registrata</Badge>
                  )}
                </div>
              )}
              {d.training !== null && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-slate-500">Formazione</span>
                    {expiredTraining.length ? <Badge tone="red">{expiredTraining.length} scaduti</Badge> : <Badge tone="green">in regola</Badge>}
                  </div>
                  <ul className="space-y-1 text-xs">
                    {d.training.slice(0, 8).map((t: any) => (
                      <li key={t.id} className="flex justify-between">
                        <span>{t.course.name}</span>
                        <span className={t.expiresAt && Date.parse(t.expiresAt) < Date.now() ? 'text-red-600' : 'text-slate-500'}>{t.expiresAt ? `scade ${fmtDate(t.expiresAt)}` : 'senza scadenza'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {d.ppe !== null && (
                <div className="flex justify-between">
                  <span className="text-slate-500">DPI consegnati</span>
                  <span>{d.ppe.length}</span>
                </div>
              )}
              {d.fitness === null && d.training === null && <p className="text-slate-500">Non hai accesso ai dati di sicurezza.</p>}
            </div>
          </Card>
          <Card title="Attività recente">
            <div className="space-y-4 text-sm">
              {d.assignments && (
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">Cantieri</div>
                  {d.assignments.length ? (
                    <ul className="space-y-1">
                      {d.assignments.slice(0, 5).map((a: any) => (
                        <li key={a.id} className="flex justify-between gap-2">
                          <span className="truncate">{a.site.code} {a.site.name}</span>
                          <span className="shrink-0 text-xs text-slate-500">{fmtDate(a.startDate)} → {a.endDate ? fmtDate(a.endDate) : 'in corso'}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-400">Nessuna assegnazione</p>
                  )}
                </div>
              )}
              {d.attendanceMonth && (
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">Mese corrente</div>
                  {d.attendanceMonth.length ? (
                    <ul className="space-y-1">
                      {d.attendanceMonth.map((a: any) => (
                        <li key={a.type} className="flex justify-between">
                          <span>{ATTENDANCE_TYPES[a.type] ?? a.type}</span>
                          <span className="tabular text-slate-600">{a.days} gg · {fmtNum(a.ordinaryHours + a.overtimeHours, 0)} h</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-400">Nessuna registrazione</p>
                  )}
                </div>
              )}
              {d.hoursByProject && (
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">Ore per commessa (90 giorni)</div>
                  {d.hoursByProject.length ? (
                    <ul className="space-y-1">
                      {d.hoursByProject.map((h: any) => (
                        <li key={h.project?.id} className="flex justify-between">
                          <span className="truncate">{h.project?.code} {h.project?.name}</span>
                          <span className="tabular text-slate-600">{fmtNum(h.hours, 0)} h</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-400">Nessuna ora</p>
                  )}
                </div>
              )}
              {!d.assignments && !d.attendanceMonth && !d.hoursByProject && <Empty />}
            </div>
          </Card>
        </div>
      )}
      {tab !== 'summary' && tab !== 'docs' && tab !== 'history' && <ResourcePage key={tab} embedded resource={tab} fixed={fixed} />}
      {tab === 'docs' && (
        <Card>
          <DocumentsPanel entityType="employees" entityId={id} />
        </Card>
      )}
      {tab === 'history' && (
        <Card>
          <HistoryPanel resource="employees" id={id} />
        </Card>
      )}
      <RecordModal def={RESOURCES.employees} record={edit ? e : null} open={edit} onClose={() => { setEdit(false); q.refetch(); }} />
    </>
  );
}
