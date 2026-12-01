'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil } from 'lucide-react';
import { OPTIONS, RESOURCES, fmtDateTime, fmtEur, fmtNum, fmtPct } from '@veltris/shared';
import { api } from '@/lib/api';
import { useCan } from '@/lib/session';
import { optMap } from '@/lib/labels';
import { Badge, Button, Card, Confirm, cx, Empty, ErrorBox, Kpi, PageHeader, Spinner, statusTone } from '@/components/ui';
import { RecordModal, ResourcePage } from '@/components/resource';
import { useToast } from '@/components/toast';

const BUDGET_STATUS = optMap(OPTIONS.budgetStatus);

export default function BudgetDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const qc = useQueryClient();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const b = useQuery({ queryKey: ['record', 'budgets', id], queryFn: () => api.get(`/r/budgets/${id}`) });
  const lines = useQuery({ queryKey: ['list', 'budgetLines', 'all', id], queryFn: () => api.get<{ items: any[] }>(`/r/budgetLines?f.budgetId=${id}&pageSize=500`) });
  const cmp = useQuery({ queryKey: ['budget-compare', b.data?.projectId], queryFn: () => api.get(`/finance/budget-compare/${b.data.projectId}`), enabled: !!b.data?.projectId && can('finance.analysis.view') });
  const approve = useMutation({
    mutationFn: () => api.post(`/r/budgets/${id}/approve`),
    onSuccess: () => {
      toast.ok('Budget approvato: ora è il budget corrente della commessa');
      setConfirm(false);
      qc.invalidateQueries();
    },
    onError: (e) => { toast.error(e); setConfirm(false); },
  });
  if (b.isLoading) return <Spinner />;
  if (b.isError) return <ErrorBox error={b.error} />;
  const bd = b.data;
  const items = lines.data?.items ?? [];
  const sum = (t: string) => items.filter((l) => l.type === t).reduce((a, l) => a + Math.round(Number(l.amount) * 100), 0) / 100;
  const rev = sum('ricavo');
  const cost = sum('costo');
  const marg = rev - cost;
  return (
    <>
      <PageHeader
        breadcrumb={<Link href="/finance/budget" className="hover:text-electric">Budget</Link>}
        title={
          <span className="flex items-center gap-3">
            {bd.name} <Badge tone={statusTone(bd.status)}>{BUDGET_STATUS[bd.status] ?? bd.status}</Badge>
          </span>
        }
        subtitle={
          <>
            <Link className="text-electric hover:underline" href={`/operations/commesse/${bd.projectId}`}>{bd.project?.code} {bd.project?.name}</Link> · Versione {bd.versionNo}
            {bd.approvedAt && ` · approvato il ${fmtDateTime(bd.approvedAt)}`}
          </>
        }
        actions={
          <>
            {can('finance.budget.update') && bd.status === 'bozza' && <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>Modifica</Button>}
            {bd._approvable && <Button variant="success" icon={<Check className="h-4 w-4" />} onClick={() => setConfirm(true)}>Approva</Button>}
          </>
        }
      />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="Ricavi a budget" value={fmtEur(rev, 0)} />
          <Kpi label="Costi a budget" value={fmtEur(cost, 0)} />
          <Kpi label="Margine previsto" value={fmtEur(marg, 0)} />
          <Kpi label="Marginalità prevista" value={rev ? fmtPct(Math.round((marg / rev) * 1000) / 10) : 'n.d.'} />
        </div>
        {bd.status !== 'bozza' && <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">Un budget approvato non è più modificabile: per cambiarlo crea una nuova versione (revisione) della commessa.</p>}
        <ResourcePage embedded resource="budgetLines" fixed={{ budgetId: id }} title="Voci di budget" pageSize={50} />
        {cmp.data && (
          <Card title="Budget corrente e consuntivo della commessa" subtitle={`Avanzamento ${fmtNum(cmp.data.project.progress, 0)}%: il budget maturato è la quota di costi a budget corrispondente`}>
            {cmp.data.categories.length ? (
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
                    {cmp.data.categories.map((c: any) => (
                      <tr key={c.categoryId} className="border-b border-slate-100">
                        <td className="py-2 pr-3">{c.code} {c.name}</td>
                        <td className="tabular py-2 pr-3 text-right">{c.budget ? fmtEur(c.budget, 0) : '—'}</td>
                        <td className="tabular py-2 pr-3 text-right text-slate-500">{c.earnedBudget ? fmtEur(c.earnedBudget, 0) : '—'}</td>
                        <td className="tabular py-2 pr-3 text-right">{fmtEur(c.actual, 0)}</td>
                        <td className={cx('tabular py-2 text-right', c.variancePct == null ? 'text-slate-400' : c.variancePct > 0 ? 'text-red-600' : 'text-emerald-700')}>
                          {c.variancePct == null ? 'n.d.' : `${c.variancePct > 0 ? '+' : ''}${fmtNum(c.variancePct, 1)}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="Nessun costo registrato" />
            )}
          </Card>
        )}
      </div>
      <RecordModal def={RESOURCES.budgets} record={edit ? bd : null} open={edit} onClose={() => { setEdit(false); b.refetch(); }} />
      <Confirm open={confirm} title="Approvare il budget?" message="Dopo l'approvazione il budget non sarà più modificabile e diventerà il budget corrente della commessa; l'eventuale versione approvata precedente sarà marcata come superata." confirmLabel="Approva" loading={approve.isPending} onConfirm={() => approve.mutate()} onClose={() => setConfirm(false)} />
    </>
  );
}
