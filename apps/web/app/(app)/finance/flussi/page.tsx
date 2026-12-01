'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { fmtDate, fmtEur } from '@veltris/shared';
import { api, qs } from '@/lib/api';
import { Badge, Card, Empty, ErrorBox, Kpi, PageHeader, Spinner } from '@/components/ui';
import { Chart, eurAxis, eurTooltip } from '@/components/chart';
import { RefSelect } from '@/components/resource';

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const label = (m: string) => `${MESI[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

function CashChart({ months }: { months: any[] }) {
  return (
    <Chart
      height={300}
      option={{
        tooltip: { trigger: 'axis', valueFormatter: (v: number) => eurTooltip(v) },
        legend: { bottom: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: '#475569', fontSize: 11 } },
        grid: { left: 8, right: 8, top: 16, bottom: 36, containLabel: true },
        xAxis: { type: 'category', data: months.map((m) => `${label(m.month)}${m.forecast ? ' ›' : ''}`), axisLine: { lineStyle: { color: '#CBD5E1' } }, axisLabel: { color: '#64748B', fontSize: 11 }, axisTick: { show: false } },
        yAxis: { type: 'value', axisLabel: { formatter: eurAxis, color: '#64748B', fontSize: 11 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
        series: [
          { name: 'Incassi', type: 'bar', barMaxWidth: 16, data: months.map((m) => ({ value: m.inflow, itemStyle: { color: '#2563EB', opacity: m.forecast ? 0.45 : 1, borderRadius: [2, 2, 0, 0] } })), itemStyle: { color: '#2563EB' } },
          { name: 'Pagamenti', type: 'bar', barMaxWidth: 16, data: months.map((m) => ({ value: -m.outflow, itemStyle: { color: '#101C32', opacity: m.forecast ? 0.45 : 1, borderRadius: [0, 0, 2, 2] } })), itemStyle: { color: '#101C32' } },
          { name: 'Flusso netto cumulato', type: 'line', smooth: true, symbol: 'none', data: months.map((m) => m.cumulative), lineStyle: { width: 2, color: '#10B981' }, itemStyle: { color: '#10B981' } },
        ],
      }}
    />
  );
}

function OverdueTable({ rows, party, empty }: { rows: any[]; party: string; empty: string }) {
  if (!rows.length) return <Empty title={empty} />;
  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-white">
          <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-4 py-2">{party}</th>
            <th className="px-2 py-2">Documento</th>
            <th className="px-2 py-2">Scadenza</th>
            <th className="px-4 py-2 text-right">Importo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-slate-100 last:border-0">
              <td className="px-4 py-2">
                <div className="font-medium text-navy">{r.party ?? '—'}</div>
                <div className="text-xs text-slate-500">
                  {r.project ? <Link className="hover:text-electric" href={`/operations/commesse/${r.project.id}`}>{r.project.code}</Link> : 'Struttura'} · {r.description}
                </div>
              </td>
              <td className="px-2 py-2 text-xs text-slate-600">{r.documentNumber ?? '—'}</td>
              <td className="px-2 py-2">
                <div className="tabular text-xs">{fmtDate(r.dueDate)}</div>
                <Badge tone={r.daysOverdue > 60 ? 'red' : r.daysOverdue > 30 ? 'amber' : 'slate'}>{r.daysOverdue} gg</Badge>
              </td>
              <td className="tabular px-4 py-2 text-right font-medium">{fmtEur(r.amount, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CashflowPage() {
  const [projectId, setProjectId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['cashflow', projectId], queryFn: () => api.get<any>(`/finance/cashflow${qs({ projectId: projectId ?? undefined })}`), placeholderData: (p) => p });
  const t = q.data?.totals;
  const next30 = t ? t.inflowNext30 - t.outflowNext30 : 0;
  return (
    <>
      <PageHeader title="Flussi di cassa" subtitle="Incassi e pagamenti degli ultimi 6 mesi e attesi nei prossimi 6, dalle scadenze di costi e ricavi" />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full sm:w-80">
          <RefSelect resource="projects" value={projectId} onChange={setProjectId} placeholder="Tutte le commesse" />
        </div>
        <p className="text-xs text-slate-500">Il flusso netto non è il saldo di banca: il saldo iniziale dei conti non è gestito.</p>
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorBox error={q.error} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Crediti da incassare" value={fmtEur(t.receivablesOpen, 0)} sub="fatture emesse non incassate" />
            <Kpi label="Crediti scaduti" value={fmtEur(t.receivablesOverdue, 0)} tone={t.receivablesOverdue > 0 ? 'down' : 'neutral'} sub={`${q.data.overdueReceivables.length} documenti`} />
            <Kpi label="Debiti da pagare" value={fmtEur(t.payablesOpen, 0)} sub="costi con scadenza non pagati" />
            <Kpi label="Debiti scaduti" value={fmtEur(t.payablesOverdue, 0)} tone={t.payablesOverdue > 0 ? 'down' : 'neutral'} sub={`${q.data.overduePayables.length} documenti`} />
            <Kpi label="Incassi prossimi 30 gg" value={fmtEur(t.inflowNext30, 0)} />
            <Kpi label="Saldo prossimi 30 gg" value={fmtEur(next30, 0)} tone={next30 >= 0 ? 'up' : 'down'} sub={`pagamenti ${fmtEur(t.outflowNext30, 0)}`} />
          </div>
          <Card title="Andamento di cassa" subtitle="Colori pieni: incassato e pagato. Colori chiari (›): atteso dalle scadenze; quanto è già scaduto è attribuito al mese in corso.">
            <CashChart months={q.data.months} />
          </Card>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card title="Crediti scaduti" subtitle="Fatture emesse oltre la scadenza di incasso, dalla più vecchia" padded={false}>
              <OverdueTable rows={q.data.overdueReceivables} party="Cliente" empty="Nessun credito scaduto" />
            </Card>
            <Card title="Debiti scaduti" subtitle="Costi oltre la scadenza di pagamento, dal più vecchio" padded={false}>
              <OverdueTable rows={q.data.overduePayables} party="Fornitore" empty="Nessun debito scaduto" />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
