'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fmtDate, fmtEur, fmtPct } from '@veltris/shared';
import { api, qs } from '@/lib/api';
import { PROJECT_STATUS, pctDelta } from '@/lib/labels';
import { Card, Empty, ErrorBox, Kpi, PageHeader, Spinner } from '@/components/ui';
import { Chart, EconomicTrend, eurAxis, eurTooltip } from '@/components/chart';
import { ProjectMarginTable } from '@/components/widgets';
import { EconFilterBar, EconFilters } from '@/components/filters';

function cmp(cur: number | null, prev: number | null, invert = false) {
  if (cur == null || prev == null) return { sub: 'periodo precedente n.d.', tone: 'neutral' as const };
  const d = pctDelta(cur, prev);
  if (d == null) return { sub: 'periodo precedente a zero', tone: 'neutral' as const };
  return { sub: `${d >= 0 ? '+' : ''}${d.toLocaleString('it-IT')}% sul periodo precedente`, tone: (invert ? d <= 0 : d >= 0) ? ('up' as const) : ('down' as const) };
}

export default function IntelligenceOverview() {
  const [f, setF] = useState<EconFilters>({ from: `${new Date().getFullYear()}-01-01` });
  const q = useQuery({ queryKey: ['intel', f], queryFn: () => api.get(`/intelligence/overview${qs(f)}`), placeholderData: (p) => p });
  const d = q.data;
  return (
    <>
      <PageHeader title="Cruscotto direzionale" subtitle="Confronto con il periodo precedente di pari durata, andamento a 24 mesi, commesse e fornitori principali" />
      <div className="mb-4">
        <EconFilterBar value={f} onChange={setF} fields={['period', 'projectId', 'customerId']} />
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorBox error={q.error} />
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Periodo {fmtDate(d.period.from)} – {fmtDate(d.period.to)}, confrontato con {fmtDate(d.period.prevFrom)} – {fmtDate(d.period.prevTo)}
          </p>
          {d.current ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Kpi label="Ricavi" value={fmtEur(d.current.revenues, 0)} {...cmp(d.current.revenues, d.previous.revenues)} />
                <Kpi label="Costi" value={fmtEur(d.current.costs, 0)} {...cmp(d.current.costs, d.previous.costs, true)} />
                <Kpi label="Margine" value={fmtEur(d.current.margin, 0)} {...cmp(d.current.margin, d.previous.margin)} />
                <Kpi label="Marginalità" value={fmtPct(d.current.marginPct)} sub={`periodo prec. ${fmtPct(d.previous.marginPct)}`} tone={(d.current.marginPct ?? 0) >= (d.previous.marginPct ?? 0) ? 'up' : 'down'} />
                <Kpi label="Produzione" value={fmtEur(d.current.production, 0)} {...cmp(d.current.production, d.previous.production)} />
                <Kpi label="Da fatturare" value={fmtEur(d.current.toInvoice, 0)} />
              </div>
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <Card title="Andamento a 24 mesi" className="xl:col-span-2">
                  <EconomicTrend data={d.trend} height={300} />
                </Card>
                <Card title="Commesse per stato">
                  <Chart
                    height={300}
                    option={{
                      tooltip: { trigger: 'item' },
                      legend: { bottom: 0, textStyle: { fontSize: 11 } },
                      series: [{ type: 'pie', radius: ['45%', '72%'], center: ['50%', '45%'], label: { formatter: '{c}', fontSize: 12 }, data: Object.entries(d.projectStatus).map(([k, v]) => ({ name: PROJECT_STATUS[k] ?? k, value: v })) }],
                    }}
                  />
                </Card>
              </div>
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <Card title="Redditività delle commesse" subtitle="Dall'inizio fino alla data di fine periodo" className="xl:col-span-2">
                  <ProjectMarginTable rows={d.projects.filter((p: any) => p.revenues || p.costs)} />
                </Card>
                <Card title="Principali fornitori" subtitle="Costi nel periodo">
                  {d.topSuppliers.length ? (
                    <Chart
                      height={Math.max(240, d.topSuppliers.length * 32)}
                      option={{
                        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => eurTooltip(v) },
                        grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
                        xAxis: { type: 'value', axisLabel: { formatter: eurAxis, fontSize: 10, color: '#64748B' }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
                        yAxis: { type: 'category', inverse: true, data: d.topSuppliers.map((s: any) => (s.label.length > 22 ? s.label.slice(0, 21) + '…' : s.label)), axisLabel: { fontSize: 11, color: '#334155' }, axisTick: { show: false } },
                        series: [{ type: 'bar', data: d.topSuppliers.map((s: any) => s.value), barMaxWidth: 14, itemStyle: { color: '#101C32' } }],
                      }}
                    />
                  ) : (
                    <Empty />
                  )}
                </Card>
              </div>
            </>
          ) : (
            <Card>
              <p className="text-sm text-slate-500">I dati economici richiedono il permesso di analisi del modulo Finance.</p>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
