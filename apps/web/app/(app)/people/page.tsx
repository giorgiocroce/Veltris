'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { fmtDate, fmtNum } from '@veltris/shared';
import { api } from '@/lib/api';
import { ATTENDANCE_TYPES } from '@/lib/labels';
import { Badge, Card, Empty, ErrorBox, Kpi, PageHeader, Select, Spinner } from '@/components/ui';
import { Chart } from '@/components/chart';

const TS: Record<string, string> = { bozza: 'Da approvare', approvata: 'Approvate', rifiutata: 'Rifiutate' };

export default function PeopleOverview() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['people-overview', days], queryFn: () => api.get(`/people/overview?days=${days}`) });
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <ErrorBox error={q.error} />;
  const d = q.data;
  const totalHours = d.timesheets?.reduce((a: number, t: any) => a + t.hours, 0) ?? 0;
  const overtime = d.attendance?.reduce((a: number, t: any) => a + t.overtimeHours, 0) ?? 0;
  return (
    <>
      <PageHeader
        title="Situazione del personale"
        subtitle="Organico, presenze, ore su commessa e contratti in scadenza"
        actions={
          <Select value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-44">
            <option value={7}>Ultimi 7 giorni</option>
            <option value={30}>Ultimi 30 giorni</option>
            <option value={90}>Ultimi 90 giorni</option>
            <option value={365}>Ultimo anno</option>
          </Select>
        }
      />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Kpi label="Dipendenti attivi" value={d.active} sub={`${d.ceased} cessati in archivio`} />
          <Kpi label="Tasso di assenza" value={d.absenceRate == null ? 'n.d.' : `${fmtNum(d.absenceRate, 1)}%`} sub="giorni di assenza su giorni registrati" />
          <Kpi label="Ore su commessa" value={fmtNum(totalHours, 0)} sub={`nel periodo`} />
          <Kpi label="Ore straordinarie" value={fmtNum(overtime, 0)} />
          <Kpi label="Ferie e permessi da approvare" value={d.leavesPending ?? 'n.d.'} />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card title="Organico per reparto">
            {d.byDepartment.length ? (
              <Chart
                height={260}
                option={{
                  tooltip: { trigger: 'item' },
                  series: [{ type: 'pie', radius: ['45%', '72%'], label: { formatter: '{b}\n{c}', fontSize: 11 }, data: d.byDepartment.map((x: any) => ({ name: x.department, value: x.count })) }],
                }}
              />
            ) : (
              <Empty />
            )}
          </Card>
          <Card title="Presenze e assenze" subtitle={`Ultimi ${d.days} giorni`}>
            {d.attendance?.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500"><th className="py-1.5">Tipo</th><th className="py-1.5 text-right">Giorni</th><th className="py-1.5 text-right">Ore ord.</th><th className="py-1.5 text-right">Straord.</th></tr>
                </thead>
                <tbody>
                  {d.attendance.map((a: any) => (
                    <tr key={a.type} className="border-b border-slate-100">
                      <td className="py-1.5">{ATTENDANCE_TYPES[a.type] ?? a.type}</td>
                      <td className="tabular py-1.5 text-right">{a.days}</td>
                      <td className="tabular py-1.5 text-right">{fmtNum(a.ordinaryHours, 0)}</td>
                      <td className="tabular py-1.5 text-right">{fmtNum(a.overtimeHours, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty title="Nessuna presenza registrata" />
            )}
          </Card>
          <Card title="Ore per commessa" subtitle="Per stato di approvazione">
            {d.timesheets?.length ? (
              <ul className="space-y-2">
                {d.timesheets.map((t: any) => (
                  <li key={t.status} className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-sm">
                    <span>{TS[t.status] ?? t.status}</span>
                    <span className="tabular font-medium">{fmtNum(t.hours, 0)} h · {t.entries} righe</span>
                  </li>
                ))}
                <li><Link href="/people/ore" className="text-xs text-electric hover:underline">Vai alle ore da approvare</Link></li>
              </ul>
            ) : (
              <Empty title="Nessuna ora registrata" />
            )}
          </Card>
        </div>
        {d.expiringContracts && (
          <Card title="Contratti in scadenza nei prossimi 60 giorni" padded={false}>
            {d.expiringContracts.length ? (
              <table className="w-full text-sm">
                <tbody>
                  {d.expiringContracts.map((c: any) => (
                    <tr key={c.id} className="border-b border-slate-100">
                      <td className="px-4 py-2"><Link className="font-medium text-navy hover:text-electric" href={`/people/dipendenti/${c.employee.id}`}>{c.employee.lastName} {c.employee.firstName}</Link></td>
                      <td className="px-3 py-2">{c.type}</td>
                      <td className="px-3 py-2 text-right"><Badge tone="amber">scade il {fmtDate(c.endDate)}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty title="Nessun contratto in scadenza" />
            )}
          </Card>
        )}
      </div>
    </>
  );
}
