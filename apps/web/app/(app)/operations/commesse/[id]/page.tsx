'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { RESOURCES, fmtDate, fmtEur, fmtNum, fmtPct } from '@veltris/shared';
import { api } from '@/lib/api';
import { useCan } from '@/lib/session';
import { ISSUE_STATUS, PROJECT_STATUS, SAFETY_TYPES, TASK_STATUS } from '@/lib/labels';
import { Badge, Button, Card, cx, Empty, ErrorBox, Kpi, PageHeader, Spinner, statusTone, Tabs } from '@/components/ui';
import { EconomicTrend } from '@/components/chart';
import { HistoryPanel, RecordModal, ResourcePage } from '@/components/resource';
import { DocumentsPanel } from '@/components/documents';

type Tab = 'summary' | 'subprojects' | 'sites' | 'tasks' | 'sal' | 'issues' | 'suppliers' | 'costs' | 'revenues' | 'budgets' | 'docs' | 'history';

function CategoryTable({ rows }: { rows: any[] }) {
  if (!rows.length) return <Empty title="Nessun costo registrato" />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="py-2 pr-3">Categoria</th>
            <th className="py-2 pr-3 text-right">Budget</th>
            <th className="py-2 pr-3 text-right">Budget maturato</th>
            <th className="py-2 pr-3 text-right">Consuntivo</th>
            <th className="py-2 text-right">Scostamento</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.categoryId} className="border-b border-slate-100 last:border-0">
              <td className="py-2 pr-3">
                <span className="text-xs text-slate-400">{c.code}</span> {c.name}
              </td>
              <td className="tabular py-2 pr-3 text-right">{c.budget ? fmtEur(c.budget, 0) : '—'}</td>
              <td className="tabular py-2 pr-3 text-right text-slate-500">{c.earnedBudget ? fmtEur(c.earnedBudget, 0) : '—'}</td>
              <td className="tabular py-2 pr-3 text-right font-medium">{fmtEur(c.actual, 0)}</td>
              <td className={cx('tabular py-2 text-right', c.variancePct == null ? 'text-slate-400' : c.variancePct > 5 ? 'font-medium text-red-600' : c.variancePct > 0 ? 'text-amber-600' : 'text-emerald-700')}>
                {c.variance == null ? 'n.d.' : `${fmtEur(c.variance, 0)} (${c.variancePct > 0 ? '+' : ''}${fmtNum(c.variancePct, 1)}%)`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Counts({ title, counts, labels, href }: { title: string; counts: Record<string, number>; labels: Record<string, string>; href?: string }) {
  const entries = Object.entries(counts);
  return (
    <Card title={title} actions={href ? <Link href={href} className="text-xs text-electric hover:underline">Apri</Link> : undefined}>
      {entries.length ? (
        <div className="flex flex-wrap gap-2">
          {entries.map(([k, v]) => (
            <div key={k} className="rounded-md bg-slate-50 px-3 py-2">
              <div className="text-[11px] text-slate-500">{labels[k] ?? k}</div>
              <div className="tabular text-lg font-semibold text-navy">{v}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">Nessun elemento</p>
      )}
    </Card>
  );
}

export default function ProjectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const [tab, setTab] = useState<Tab>('summary');
  const [edit, setEdit] = useState(false);
  const q = useQuery({ queryKey: ['project-summary', id], queryFn: () => api.get(`/operations/projects/${id}/summary`) });
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <ErrorBox error={q.error} />;
  const { project: p, sites, tasks, issues, sal, hours, safety, economics: e } = q.data;
  const fixed = { projectId: id };
  const show = (k: keyof typeof RESOURCES) => can(`${RESOURCES[k].module}.${RESOURCES[k].perm}.view`);

  return (
    <>
      <PageHeader
        breadcrumb={<Link href="/operations/commesse" className="hover:text-electric">Commesse</Link>}
        title={
          <span className="flex items-center gap-3">
            {p.code} · {p.name} <Badge tone={statusTone(p.status)}>{PROJECT_STATUS[p.status]}</Badge>
          </span>
        }
        subtitle={[p.customer?.name, p.manager ? `Resp. ${p.manager.firstName} ${p.manager.lastName}` : null, p.startDate ? `${fmtDate(p.startDate)} → ${fmtDate(p.endDate)}` : null].filter(Boolean).join(' · ')}
        actions={can('operations.project.update') && <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>Modifica</Button>}
      />
      <div className="mb-4">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'summary', label: 'Riepilogo' },
            { key: 'subprojects', label: 'Sottocommesse' },
            { key: 'sites', label: 'Cantieri', hidden: !show('sites') },
            { key: 'tasks', label: 'Attività', hidden: !show('tasks') },
            { key: 'sal', label: 'SAL', hidden: !show('workProgress') },
            { key: 'issues', label: 'Problematiche', hidden: !show('issues') },
            { key: 'suppliers', label: 'Fornitori' },
            { key: 'costs', label: 'Costi', hidden: !show('costs') },
            { key: 'revenues', label: 'Ricavi', hidden: !show('revenues') },
            { key: 'budgets', label: 'Budget', hidden: !show('budgets') },
            { key: 'docs', label: 'Documenti', hidden: !can('core.document.view') },
            { key: 'history', label: 'Cronologia' },
          ]}
        />
      </div>

      {tab === 'summary' && (
        <div className="space-y-4">
          {e ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Kpi label="Importo contrattuale" value={fmtEur(p.contractAmount, 0)} sub={e.budgetVersion != null ? `Budget v${e.budgetVersion} in vigore` : 'Nessun budget approvato'} />
                <Kpi label="Ricavi" value={fmtEur(e.revenues, 0)} sub={`Budget ${fmtEur(e.budgetCurrent?.revenues ?? 0, 0)}`} />
                <Kpi label="Costi" value={fmtEur(e.costs, 0)} sub={`Budget ${fmtEur(e.budgetCurrent?.costs ?? 0, 0)}`} />
                <Kpi label="Margine" value={fmtPct(e.marginPct)} sub={`${fmtEur(e.margin, 0)} · previsto ${fmtPct(e.budgetCurrent?.marginPct)}`} tone={e.marginPct == null ? 'neutral' : e.marginPct >= (e.budgetCurrent?.marginPct ?? 0) ? 'up' : 'down'} />
                <Kpi label="Avanzamento (ultimo SAL)" value={`${fmtNum(e.progress, 0)}%`} sub={`Prodotto ${fmtEur(e.production, 0)}`} />
                <Kpi
                  label="Scostamento costi"
                  value={e.costVariancePct == null ? 'n.d.' : `${e.costVariancePct > 0 ? '+' : ''}${fmtNum(e.costVariancePct, 1)}%`}
                  sub={`vs budget maturato ${fmtEur(e.earnedBudgetCost, 0)}`}
                  tone={e.costVariancePct == null ? 'neutral' : e.costVariancePct > 0 ? 'down' : 'up'}
                />
              </div>
              <Forecast e={e} />
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <Card title="Andamento mensile" subtitle="Ricavi, costi e margine cumulato della commessa">
                  {e.monthly.length ? <EconomicTrend data={e.monthly} /> : <Empty title="Nessun movimento" />}
                </Card>
                <Card title="Budget e consuntivo per categoria" subtitle="Il budget maturato è proporzionale all'avanzamento">
                  <CategoryTable rows={e.categories} />
                </Card>
              </div>
            </>
          ) : (
            <Card>
              <p className="text-sm text-slate-500">I dati economici della commessa sono visibili solo a chi ha accesso al modulo Finance.</p>
            </Card>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Counts title="Attività" counts={tasks} labels={TASK_STATUS} />
            <Counts title="Problematiche" counts={issues} labels={ISSUE_STATUS} />
            {safety && <Counts title="Sicurezza" counts={safety} labels={SAFETY_TYPES} />}
            {hours != null && (
              <Card title="Ore lavorate">
                <div className="tabular text-2xl font-semibold text-navy">{fmtNum(hours, 0)} h</div>
                <p className="mt-1 text-xs text-slate-500">Totale ore registrate sulla commessa</p>
              </Card>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card title="Cantieri" padded={false}>
              {sites.length ? (
                <table className="w-full text-sm">
                  <tbody>
                    {sites.map((s: any) => (
                      <tr key={s.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-4 py-2 font-medium text-navy">{s.code}</td>
                        <td className="px-2 py-2">{s.name}<div className="text-xs text-slate-500">{s.city}</div></td>
                        <td className="px-2 py-2 text-xs text-slate-500">{s.manager ? `${s.manager.firstName} ${s.manager.lastName}` : '—'}</td>
                        <td className="px-2 py-2 text-xs text-slate-500">{s._count.assignments} persone</td>
                        <td className="px-4 py-2 text-right"><Badge tone={statusTone(s.status)}>{s.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Empty title="Nessun cantiere" />
              )}
            </Card>
            <Card title="Stati di avanzamento lavori" padded={false}>
              {sal.length ? (
                <table className="w-full text-sm">
                  <tbody>
                    {sal.map((s: any) => (
                      <tr key={s.number} className="border-b border-slate-100 last:border-0">
                        <td className="px-4 py-2 font-medium text-navy">SAL {s.number}</td>
                        <td className="tabular px-2 py-2">{fmtDate(s.date)}</td>
                        <td className="tabular px-2 py-2 text-right">{fmtNum(s.percent, 1)}%</td>
                        <td className="tabular px-2 py-2 text-right">{fmtEur(s.amount, 0)}</td>
                        <td className="px-4 py-2 text-right"><Badge tone={statusTone(s.status)}>{s.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Empty title="Nessun SAL" />
              )}
            </Card>
          </div>
          {p.description && (
            <Card title="Descrizione">
              <p className="whitespace-pre-line text-sm text-slate-700">{p.description}</p>
            </Card>
          )}
        </div>
      )}
      {tab === 'subprojects' && <ResourcePage embedded resource="subprojects" fixed={fixed} />}
      {tab === 'sites' && <ResourcePage embedded resource="sites" fixed={fixed} />}
      {tab === 'tasks' && <ResourcePage embedded resource="tasks" fixed={fixed} />}
      {tab === 'sal' && <ResourcePage embedded resource="workProgress" fixed={fixed} />}
      {tab === 'issues' && <ResourcePage embedded resource="issues" fixed={fixed} />}
      {tab === 'suppliers' && <ResourcePage embedded resource="projectSuppliers" fixed={fixed} />}
      {tab === 'costs' && <ResourcePage embedded resource="costs" fixed={fixed} />}
      {tab === 'revenues' && <ResourcePage embedded resource="revenues" fixed={fixed} />}
      {tab === 'budgets' && <ResourcePage embedded resource="budgets" fixed={fixed} />}
      {tab === 'docs' && (
        <Card>
          <DocumentsPanel entityType="projects" entityId={id} />
        </Card>
      )}
      {tab === 'history' && (
        <Card>
          <HistoryPanel resource="projects" id={id} />
        </Card>
      )}
      <RecordModal def={RESOURCES.projects} record={edit ? p : null} open={edit} onClose={() => { setEdit(false); q.refetch(); }} />
    </>
  );
}

/** Previsione a finire: dove arriverà la commessa se il lavoro residuo costa quanto previsto a budget. */
function Forecast({ e }: { e: any }) {
  const f = e.forecast;
  if (!f)
    return (
      <Card title="Previsione a finire">
        <p className="text-sm text-slate-500">Per stimare il risultato a fine commessa servono un budget dei costi in vigore oppure un SAL approvato, e un ricavo atteso (budget ricavi o importo contrattuale).</p>
      </Card>
    );
  const planned = e.budgetCurrent?.marginPct ?? null;
  const delta = planned != null && f.marginAtCompletionPct != null ? f.marginAtCompletionPct - planned : null;
  const tone = f.marginAtCompletionPct == null ? 'text-slate-500' : f.marginAtCompletionPct < 0 ? 'text-red-600' : delta != null && delta < 0 ? 'text-amber-600' : 'text-emerald-700';
  const total = f.costAtCompletion || 1;
  return (
    <Card
      title="Previsione a finire"
      subtitle={f.method === 'budget_residuo' ? 'Costi sostenuti più il budget dei costi non ancora maturato' : 'Nessun budget dei costi: proiezione dei costi sostenuti sull’avanzamento'}
    >
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div><div className="text-xs text-slate-500">Ricavo a vita intera</div><div className="tabular text-lg font-semibold text-navy">{fmtEur(f.revenueAtCompletion, 0)}</div></div>
        <div><div className="text-xs text-slate-500">Costo a finire</div><div className="tabular text-lg font-semibold text-navy">{fmtEur(f.costToComplete, 0)}</div></div>
        <div><div className="text-xs text-slate-500">Costo previsto a finire</div><div className="tabular text-lg font-semibold text-navy">{fmtEur(f.costAtCompletion, 0)}</div></div>
        <div>
          <div className="text-xs text-slate-500">Margine previsto a finire</div>
          <div className={`tabular text-lg font-semibold ${tone}`}>{fmtPct(f.marginAtCompletionPct)} <span className="text-sm font-normal">({fmtEur(f.marginAtCompletion, 0)})</span></div>
          {delta != null && <div className="text-xs text-slate-500">{delta >= 0 ? '+' : ''}{fmtNum(delta, 1)} punti rispetto al budget ({fmtPct(planned)})</div>}
        </div>
      </div>
      <div className="mt-4">
        <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Costi sostenuti ${fmtEur(e.costs, 0)}, costo a finire ${fmtEur(f.costToComplete, 0)}`}>
          <div className="h-full bg-navy" style={{ width: `${(e.costs / total) * 100}%` }} />
          <div className="h-full bg-electric/40" style={{ width: `${(f.costToComplete / total) * 100}%` }} />
        </div>
        <div className="mt-1.5 flex gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-navy" />Sostenuti {fmtEur(e.costs, 0)}</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-electric/40" />Da sostenere {fmtEur(f.costToComplete, 0)}</span>
        </div>
      </div>
    </Card>
  );
}
