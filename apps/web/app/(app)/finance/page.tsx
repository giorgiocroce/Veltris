'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText, Info } from 'lucide-react';
import { KPI_DEFINITIONS, fmtEur, fmtNum, fmtPct } from '@veltris/shared';
import { api, qs } from '@/lib/api';
import { useCan } from '@/lib/session';
import { Button, Card, Empty, ErrorBox, Kpi, Modal, PageHeader, Spinner } from '@/components/ui';
import { Chart, EconomicTrend, eurAxis, eurTooltip } from '@/components/chart';
import { ProjectMarginTable } from '@/components/widgets';
import { EconFilterBar, EconFilters } from '@/components/filters';
import { useToast } from '@/components/toast';

export default function FinanceAnalysis() {
  const can = useCan();
  const toast = useToast();
  const [f, setF] = useState<EconFilters>({ from: `${new Date().getFullYear()}-01-01` });
  const [defs, setDefs] = useState(false);
  const q = useQuery({ queryKey: ['finance-analysis', f], queryFn: () => api.get(`/finance/analysis${qs(f)}`), placeholderData: (p) => p });
  const t = q.data?.totals;
  const exp = (format: string) => api.download(`/finance/report${qs({ ...f, format })}`).catch(toast.error);
  return (
    <>
      <PageHeader
        title="Analisi economica"
        subtitle="Ricavi, costi e marginalità per periodo, commessa, cliente, fornitore e categoria"
        actions={
          <>
            <Button icon={<Info className="h-4 w-4" />} onClick={() => setDefs(true)}>Come si calcolano</Button>
            {can('finance.analysis.export') && (
              <>
                <Button icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => exp('xlsx')}>Excel</Button>
                <Button variant="primary" icon={<FileText className="h-4 w-4" />} onClick={() => exp('pdf')}>Report PDF</Button>
              </>
            )}
          </>
        }
      />
      <div className="mb-4">
        <EconFilterBar value={f} onChange={setF} />
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorBox error={q.error} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Ricavi" value={fmtEur(t.revenues, 0)} sub={`${t.revenueCount} movimenti`} />
            <Kpi label="Costi" value={fmtEur(t.costs, 0)} sub={`${t.costCount} movimenti`} />
            <Kpi label="Margine lordo" value={fmtEur(t.margin, 0)} tone={t.margin >= 0 ? 'up' : 'down'} sub={t.margin >= 0 ? 'positivo' : 'negativo'} />
            <Kpi label="Marginalità" value={fmtPct(t.marginPct)} />
            <Kpi label="Incidenza costi" value={fmtPct(t.costIncidencePct)} sub="costi su ricavi" />
            <Kpi label="Produzione da fatturare" value={fmtEur(t.toInvoice, 0)} sub={`Prodotto ${fmtEur(t.production, 0)}`} />
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card title="Andamento mensile" subtitle="Ricavi e costi per mese, margine cumulato nel periodo" className="xl:col-span-2">
              {q.data.monthly.length ? <EconomicTrend data={q.data.monthly} height={300} /> : <Empty title="Nessun movimento nel periodo" />}
            </Card>
            <Card title="Costi per categoria">
              {q.data.categories.length ? (
                <Chart
                  height={300}
                  option={{
                    tooltip: { trigger: 'item', valueFormatter: (v: number) => eurTooltip(v) },
                    legend: { type: 'scroll', bottom: 0, textStyle: { fontSize: 11, color: '#475569' } },
                    series: [{ type: 'pie', radius: ['45%', '72%'], center: ['50%', '42%'], label: { show: false }, data: q.data.categories.map((c: any) => ({ name: c.name, value: c.actual })) }],
                  }}
                />
              ) : (
                <Empty title="Nessun costo" />
              )}
            </Card>
          </div>
          <Card title="Redditività per commessa" subtitle="Avanzamento dall'ultimo SAL approvato; scostamento costi rispetto al budget maturato">
            <ProjectMarginTable rows={q.data.projects.filter((p: any) => p.revenues || p.costs)} />
          </Card>
          <Card title="Confronto costi per categoria" subtitle="Consuntivo e budget maturato (quota del budget in proporzione all'avanzamento)">
            <Chart
              height={Math.max(220, q.data.categories.length * 34)}
              option={{
                tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => eurTooltip(v) },
                legend: { bottom: 0, textStyle: { fontSize: 11, color: '#475569' } },
                grid: { left: 8, right: 16, top: 8, bottom: 32, containLabel: true },
                xAxis: { type: 'value', axisLabel: { formatter: eurAxis, color: '#64748B', fontSize: 11 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
                yAxis: { type: 'category', inverse: true, data: q.data.categories.map((c: any) => c.name), axisLabel: { color: '#334155', fontSize: 11 }, axisTick: { show: false } },
                series: [
                  { name: 'Consuntivo', type: 'bar', data: q.data.categories.map((c: any) => c.actual), barMaxWidth: 12, itemStyle: { color: '#2563EB' } },
                  { name: 'Budget maturato', type: 'bar', data: q.data.categories.map((c: any) => c.earnedBudget ?? 0), barMaxWidth: 12, itemStyle: { color: '#CBD5E1' } },
                ],
              }}
            />
            <p className="mt-2 text-xs text-slate-500">
              Quota costi per categoria:{' '}
              {q.data.categories.map((c: any) => `${c.name} ${fmtNum(c.share, 1)}%`).join(' · ')}
            </p>
          </Card>
        </div>
      )}
      <Modal open={defs} onClose={() => setDefs(false)} title="Come sono calcolati gli indicatori">
        <ul className="divide-y divide-slate-100 text-sm">
          {KPI_DEFINITIONS.map((k) => (
            <li key={k.key} className="py-2">
              <div className="font-medium text-navy">{k.label}</div>
              <div className="font-mono text-xs text-slate-600">{k.formula}</div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">Gli importi sono calcolati al centesimo. Se i ricavi sono zero, le percentuali non sono calcolabili e vengono mostrate come “n.d.”.</p>
      </Modal>
    </>
  );
}
