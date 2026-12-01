'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { OPTIONS, fmtNum } from '@veltris/shared';
import { api } from '@/lib/api';
import { DEADLINE_TYPES, optMap } from '@/lib/labels';
import { Badge, Card, Empty, ErrorBox, Kpi, PageHeader, Spinner } from '@/components/ui';

const REC = optMap(OPTIONS.safetyRecordType);

export default function SafetyOverview() {
  const q = useQuery({ queryKey: ['safety-overview'], queryFn: () => api.get('/safety/overview') });
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <ErrorBox error={q.error} />;
  const d = q.data;
  const types = [...new Set([...Object.keys(d.deadlines30), ...Object.keys(d.overdue)])];
  const recByType: Record<string, { count: number; open: number }> = {};
  for (const r of d.records ?? []) {
    recByType[r.type] ??= { count: 0, open: 0 };
    recByType[r.type].count += r.count;
    if (r.status !== 'chiusa') recByType[r.type].open += r.count;
  }
  const year = new Date().getFullYear();
  return (
    <>
      <PageHeader title="Cruscotto sicurezza" subtitle={`Indicatori da inizio ${year}, scadenze e conformità del personale nei cantieri attivi`} />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Kpi label="Infortuni" value={d.injuriesYtd} sub={`${d.daysLostYtd} giorni persi`} tone={d.injuriesYtd ? 'down' : 'up'} />
          <Kpi label="Indice di frequenza" value={d.frequencyIndex == null ? 'n.d.' : fmtNum(d.frequencyIndex, 2)} sub="infortuni × 1.000.000 / ore lavorate" />
          <Kpi label="Indice di gravità" value={d.severityIndex == null ? 'n.d.' : fmtNum(d.severityIndex, 2)} sub="giorni persi × 1.000 / ore lavorate" />
          <Kpi label="Ore lavorate" value={fmtNum(d.hoursWorkedYtd, 0)} sub="da presenze registrate" />
          <Kpi label="Segnalazioni aperte" value={d.openRecords ?? 'n.d.'} />
          <Kpi label="Personale non conforme" value={d.compliance?.length ?? 'n.d.'} tone={d.compliance?.length ? 'down' : 'up'} sub="nei cantieri attivi" />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card title="Scadenze di sicurezza" subtitle="Entro 30 giorni e già scadute" actions={<Link href="/scadenze?module=safety" className="text-xs text-electric hover:underline">Scadenzario</Link>}>
            {types.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500"><th className="py-1.5">Tipo</th><th className="py-1.5 text-right">Entro 30 gg</th><th className="py-1.5 text-right">Scadute</th></tr>
                </thead>
                <tbody>
                  {types.map((t) => (
                    <tr key={t} className="border-b border-slate-100">
                      <td className="py-1.5">{DEADLINE_TYPES[t] ?? t}</td>
                      <td className="tabular py-1.5 text-right">{d.deadlines30[t] ?? 0}</td>
                      <td className="py-1.5 text-right">{d.overdue[t] ? <Badge tone="red">{d.overdue[t]}</Badge> : <span className="text-slate-400">0</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty title="Nessuna scadenza nei prossimi 30 giorni" />
            )}
          </Card>
          <Card title={`Segnalazioni ${year}`} actions={<Link href="/safety/segnalazioni" className="text-xs text-electric hover:underline">Registro</Link>}>
            {Object.keys(recByType).length ? (
              <div className="grid grid-cols-2 gap-3">
                {Object.entries(recByType).map(([t, v]) => (
                  <div key={t} className="rounded-md bg-slate-50 px-3 py-2.5">
                    <div className="text-[11px] text-slate-500">{REC[t] ?? t}</div>
                    <div className="tabular text-xl font-semibold text-navy">{v.count}</div>
                    <div className="text-[11px] text-slate-500">{v.open} ancora aperte</div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty title={d.records ? 'Nessuna segnalazione' : 'Non hai accesso alle segnalazioni'} />
            )}
          </Card>
        </div>
        {d.compliance && (
          <Card title="Conformità del personale assegnato ai cantieri attivi" subtitle="Formazione scaduta, idoneità mancante, non idonea o visita scaduta" padded={false}>
            {d.compliance.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500"><th className="px-4 py-2">Dipendente</th><th className="px-3 py-2">Cantiere</th><th className="px-3 py-2">Problemi</th></tr>
                </thead>
                <tbody>
                  {d.compliance.map((c: any, i: number) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="px-4 py-2"><Link href={`/people/dipendenti/${c.employeeId}`} className="font-medium text-navy hover:text-electric">{c.name}</Link></td>
                      <td className="px-3 py-2 text-slate-600">{c.site}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">{c.problems.map((p: string) => <Badge key={p} tone="red"><AlertTriangle className="mr-1 h-3 w-3" />{p}</Badge>)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex items-center gap-2 px-4 py-6 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Tutto il personale assegnato è in regola</div>
            )}
          </Card>
        )}
        {d.documents && (
          <Card title="Documenti di sicurezza" actions={<Link href="/safety/documenti" className="text-xs text-electric hover:underline">Apri</Link>}>
            <div className="flex flex-wrap gap-2">
              {d.documents.map((x: any) => (
                <div key={x.type + x.status} className="rounded-md bg-slate-50 px-3 py-2 text-sm">
                  <b>{x.type}</b> <span className="text-slate-500">{x.status}</span> · {x.count}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
