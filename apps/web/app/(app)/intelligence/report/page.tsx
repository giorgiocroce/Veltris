'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { fmtEur, fmtPct } from '@veltris/shared';
import { api, qs } from '@/lib/api';
import { useCan } from '@/lib/session';
import { Button, Card, cx, Empty, ErrorBox, Field, PageHeader, Select, Spinner } from '@/components/ui';
import { Chart, eurAxis, eurTooltip } from '@/components/chart';
import { EconFilterBar, EconFilters } from '@/components/filters';
import { useToast } from '@/components/toast';

const DATASETS = { economics: 'Ricavi, costi e margine', costs: 'Costi', revenues: 'Ricavi' };
const DIMENSIONS: Record<string, { label: string; datasets: string[] }> = {
  project: { label: 'Commessa', datasets: ['economics', 'costs', 'revenues'] },
  subproject: { label: 'Sottocommessa', datasets: ['economics', 'costs', 'revenues'] },
  month: { label: 'Mese', datasets: ['economics', 'costs', 'revenues'] },
  category: { label: 'Categoria', datasets: ['costs', 'revenues'] },
  supplier: { label: 'Fornitore', datasets: ['costs'] },
  customer: { label: 'Cliente', datasets: ['revenues'] },
  costCenter: { label: 'Centro di costo', datasets: ['costs'] },
};

/** Generatore di report: misura × dimensione × filtri, con grafico, tabella ed esportazione. */
export default function ReportBuilder() {
  const can = useCan();
  const toast = useToast();
  const [dataset, setDataset] = useState<keyof typeof DATASETS>('economics');
  const [dimension, setDimension] = useState('project');
  const [f, setF] = useState<EconFilters>({ from: `${new Date().getFullYear()}-01-01` });
  const params = { dataset, dimension, ...f };
  const q = useQuery({ queryKey: ['report', params], queryFn: () => api.get(`/intelligence/report${qs(params)}`), placeholderData: (p) => p });
  const dims = Object.entries(DIMENSIONS).filter(([, v]) => v.datasets.includes(dataset));
  const rows: any[] = q.data?.rows ?? [];
  const eco = dataset === 'economics';
  const total = rows.reduce((a, r) => a + (eco ? 0 : r.value), 0);
  const exp = (format: string) => api.download(`/intelligence/report${qs({ ...params, format })}`).catch(toast.error);
  const top = rows.slice(0, 20);
  return (
    <>
      <PageHeader
        title="Generatore di report"
        subtitle="Scegli cosa misurare, come raggrupparlo e quali filtri applicare"
        actions={
          can('intelligence.report.export') && (
            <>
              <Button icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => exp('xlsx')}>Excel</Button>
              <Button onClick={() => exp('csv')}>CSV</Button>
              <Button variant="primary" icon={<FileText className="h-4 w-4" />} onClick={() => exp('pdf')}>PDF</Button>
            </>
          )
        }
      />
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-white p-4">
          <Field label="Misura" className="w-64">
            <Select value={dataset} onChange={(e) => { const ds = e.target.value as keyof typeof DATASETS; setDataset(ds); if (!DIMENSIONS[dimension].datasets.includes(ds)) setDimension('project'); }}>
              {Object.entries(DATASETS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Raggruppa per" className="w-64">
            <Select value={dimension} onChange={(e) => setDimension(e.target.value)}>
              {dims.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </Field>
        </div>
        <EconFilterBar value={f} onChange={setF} />
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorBox error={q.error} />
      ) : !rows.length ? (
        <Card><Empty title="Nessun dato con questi criteri" /></Card>
      ) : (
        <div className="space-y-4">
          <Card title={`${DATASETS[dataset]} per ${DIMENSIONS[dimension].label.toLowerCase()}`} subtitle={rows.length > 20 && dimension !== 'month' ? 'Grafico: prime 20 voci' : undefined}>
            <Chart
              height={dimension === 'month' ? 300 : Math.max(240, top.length * 30)}
              option={
                dimension === 'month'
                  ? {
                      tooltip: { trigger: 'axis', valueFormatter: (v: number) => eurTooltip(v) },
                      legend: { bottom: 0 },
                      grid: { left: 8, right: 8, top: 16, bottom: 32, containLabel: true },
                      xAxis: { type: 'category', data: rows.map((r) => r.label), axisLabel: { fontSize: 11, color: '#64748B' } },
                      yAxis: { type: 'value', axisLabel: { formatter: eurAxis, fontSize: 11, color: '#64748B' }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
                      series: eco
                        ? [{ name: 'Ricavi', type: 'bar', data: rows.map((r) => r.revenues), itemStyle: { color: '#2563EB' } }, { name: 'Costi', type: 'bar', data: rows.map((r) => r.costs), itemStyle: { color: '#101C32' } }]
                        : [{ name: DATASETS[dataset], type: 'bar', data: rows.map((r) => r.value), itemStyle: { color: '#2563EB' } }],
                    }
                  : {
                      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => eurTooltip(v) },
                      legend: eco ? { bottom: 0 } : undefined,
                      grid: { left: 8, right: 16, top: 8, bottom: eco ? 32 : 8, containLabel: true },
                      xAxis: { type: 'value', axisLabel: { formatter: eurAxis, fontSize: 10, color: '#64748B' }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
                      yAxis: { type: 'category', inverse: true, data: top.map((r) => (r.label.length > 34 ? r.label.slice(0, 33) + '…' : r.label)), axisLabel: { fontSize: 11, color: '#334155' }, axisTick: { show: false } },
                      series: eco
                        ? [{ name: 'Ricavi', type: 'bar', data: top.map((r) => r.revenues), barMaxWidth: 12, itemStyle: { color: '#2563EB' } }, { name: 'Costi', type: 'bar', data: top.map((r) => r.costs), barMaxWidth: 12, itemStyle: { color: '#101C32' } }]
                        : [{ type: 'bar', data: top.map((r) => r.value), barMaxWidth: 14, itemStyle: { color: '#2563EB' } }],
                    }
              }
            />
          </Card>
          <Card padded={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2">{DIMENSIONS[dimension].label}</th>
                    {eco ? (
                      <>
                        <th className="px-3 py-2 text-right">Ricavi</th><th className="px-3 py-2 text-right">Costi</th><th className="px-3 py-2 text-right">Margine</th><th className="px-3 py-2 text-right">Marginalità</th>
                      </>
                    ) : (
                      <>
                        <th className="px-3 py-2 text-right">Importo</th><th className="px-3 py-2 text-right">Quota</th><th className="px-3 py-2 text-right">Movimenti</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="px-4 py-2">{r.label}</td>
                      {eco ? (
                        <>
                          <td className="tabular px-3 py-2 text-right">{fmtEur(r.revenues)}</td>
                          <td className="tabular px-3 py-2 text-right">{fmtEur(r.costs)}</td>
                          <td className={cx('tabular px-3 py-2 text-right', r.margin < 0 && 'text-red-600')}>{fmtEur(r.margin)}</td>
                          <td className="tabular px-3 py-2 text-right">{fmtPct(r.marginPct)}</td>
                        </>
                      ) : (
                        <>
                          <td className="tabular px-3 py-2 text-right">{fmtEur(r.value)}</td>
                          <td className="tabular px-3 py-2 text-right text-slate-500">{total ? fmtPct(Math.round((r.value / total) * 1000) / 10) : 'n.d.'}</td>
                          <td className="tabular px-3 py-2 text-right text-slate-500">{r.count ?? "—"}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
                {!eco && (
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-4 py-2">Totale</td>
                      <td className="tabular px-3 py-2 text-right">{fmtEur(total)}</td>
                      <td />
                      <td className="tabular px-3 py-2 text-right">{rows.reduce((a, r) => a + (r.count ?? 0), 0)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
