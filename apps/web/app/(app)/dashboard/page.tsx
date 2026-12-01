'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Building2, CheckCircle2, HardHat, LayoutGrid, Users } from 'lucide-react';
import { fmtEur, fmtPct, fmtDate } from '@veltris/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { areaIncludes, useArea } from '@/lib/area';
import { pctDelta, TASK_STATUS } from '@/lib/labels';
import { Badge, Button, Card, Empty, ErrorBox, Kpi, Modal, PageHeader, Spinner, statusTone } from '@/components/ui';
import { EconomicTrend } from '@/components/chart';
import { DeadlineList, LinkRow, ProjectMarginTable } from '@/components/widgets';
import { useToast } from '@/components/toast';

const KPI_KEYS = ['kpi_projects', 'kpi_sites', 'kpi_revenues', 'kpi_costs', 'kpi_margin', 'kpi_to_invoice'];

function delta(cur: number, prev: number, invert = false) {
  const d = pctDelta(cur, prev);
  if (d == null) return { sub: 'nessun dato anno precedente', tone: 'neutral' as const };
  const good = invert ? d <= 0 : d >= 0;
  return { sub: `${d >= 0 ? '+' : ''}${d.toLocaleString('it-IT')}% vs stesso periodo anno prec.`, tone: good ? ('up' as const) : ('down' as const) };
}

function Customize({ open, onClose, layout, available }: { open: boolean; onClose: () => void; layout: string[]; available: { key: string; label: string }[] }) {
  const [sel, setSel] = useState<string[]>(layout);
  const qc = useQueryClient();
  const toast = useToast();
  const save = useMutation({
    mutationFn: () => api.put('/dashboard/layout', { widgets: sel }),
    onSuccess: () => { toast.ok('Dashboard aggiornata'); qc.invalidateQueries({ queryKey: ['dashboard'] }); onClose(); },
    onError: (e) => toast.error(e),
  });
  const move = (k: string, d: number) => setSel((s) => { const i = s.indexOf(k); const j = i + d; if (j < 0 || j >= s.length) return s; const n = [...s]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const ordered = [...sel.map((k) => available.find((a) => a.key === k)!).filter(Boolean), ...available.filter((a) => !sel.includes(a.key))];
  return (
    <Modal open={open} onClose={onClose} title="Personalizza la dashboard" footer={<><Button onClick={onClose}>Annulla</Button><Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Salva</Button></>}>
      <p className="mb-3 text-sm text-slate-500">Scegli i riquadri da mostrare e il loro ordine. Sono disponibili solo quelli consentiti dal tuo ruolo.</p>
      <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
        {ordered.map((w) => {
          const on = sel.includes(w.key);
          return (
            <li key={w.key} className="flex items-center gap-3 px-3 py-2">
              <input type="checkbox" checked={on} onChange={(e) => setSel((s) => (e.target.checked ? [...s, w.key] : s.filter((x) => x !== w.key)))} />
              <span className={on ? 'flex-1 text-sm text-slate-800' : 'flex-1 text-sm text-slate-400'}>{w.label}</span>
              {on && (
                <span className="flex gap-1">
                  <button className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => move(w.key, -1)} aria-label="Sposta su"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => move(w.key, 1)} aria-label="Sposta giù"><ArrowDown className="h-3.5 w-3.5" /></button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

export default function DashboardPage() {
  const me = useSession();
  const { area } = useArea();
  const [custom, setCustom] = useState(false);
  const q = useQuery({ queryKey: ['dashboard', me.company?.id, area?.key], queryFn: () => api.get(`/dashboard${area ? `?modules=${area.deadlineModules.join(',')}` : ''}`) });
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <ErrorBox error={q.error} />;
  const raw = q.data as { layout: string[]; available: { key: string; label: string }[]; data: any };
  // nella dashboard compaiono solo i riquadri pertinenti all'area di lavoro scelta
  const inArea = (k: string) => !area || area.widgets === 'all' || area.widgets.includes(k);
  const layout = raw.layout.filter(inArea);
  const available = raw.available.filter((w) => inArea(w.key));
  const data = raw.data;
  const approvals = (data.approvals ?? []).filter((a: any) => !area || areaIncludes(area, String(a.href).split('?')[0]));
  const eco = data.economics;
  const year = new Date().getFullYear();

  const kpi = (k: string) => {
    switch (k) {
      case 'kpi_projects':
        return <Kpi key={k} label="Commesse aperte" value={data.kpi_projects.active} sub={`${data.kpi_projects.offers} in offerta`} icon={<HardHat className="h-4 w-4" />} />;
      case 'kpi_sites':
        return <Kpi key={k} label="Cantieri attivi" value={data.kpi_sites.active} icon={<Building2 className="h-4 w-4" />} />;
      case 'kpi_revenues':
        return <Kpi key={k} label={`Ricavi ${year}`} value={fmtEur(eco.current.revenues, 0)} {...delta(eco.current.revenues, eco.previous.revenues)} />;
      case 'kpi_costs':
        return <Kpi key={k} label={`Costi ${year}`} value={fmtEur(eco.current.costs, 0)} {...delta(eco.current.costs, eco.previous.costs, true)} />;
      case 'kpi_margin':
        return <Kpi key={k} label="Marginalità lorda" value={fmtPct(eco.current.marginPct)} sub={`Margine ${fmtEur(eco.current.margin, 0)} · anno prec. ${fmtPct(eco.previous.marginPct)}`} tone={eco.current.marginPct != null && eco.previous.marginPct != null ? (eco.current.marginPct >= eco.previous.marginPct ? 'up' : 'down') : 'neutral'} />;
      case 'kpi_to_invoice':
        return <Kpi key={k} label="Produzione da fatturare" value={fmtEur(eco.current.toInvoice, 0)} sub={`Prodotto ${fmtEur(eco.current.production, 0)} · fatturato ${fmtEur(eco.current.invoiced, 0)}`} />;
    }
    return null;
  };

  const block = (k: string) => {
    switch (k) {
      case 'trend':
        return (
          <Card key={k} title="Andamento economico" subtitle="Ricavi e costi mensili, ultimi 12 mesi" className="xl:col-span-2">
            <EconomicTrend data={data.trend} />
          </Card>
        );
      case 'projects_margin':
        return (
          <Card key={k} title="Marginalità per commessa" subtitle="Commesse aperte; scostamento costi rispetto al budget maturato" className="xl:col-span-2" actions={<Link href="/finance" className="text-xs text-electric hover:underline">Analisi completa</Link>}>
            <ProjectMarginTable rows={data.projects_margin} limit={8} />
          </Card>
        );
      case 'deadlines':
        return (
          <Card key={k} title="Scadenze imminenti" subtitle={`${data.deadlines.total} entro 30 giorni${data.deadlines.overdue ? `, ${data.deadlines.overdue} già scadute` : ''}`} actions={<Link href="/scadenze" className="text-xs text-electric hover:underline">Scadenzario</Link>}>
            <DeadlineList items={data.deadlines.items} />
          </Card>
        );
      case 'tasks':
        return (
          <Card key={k} title="Attività da completare" subtitle={`${data.tasks.total} aperte${data.tasks.blocked ? `, ${data.tasks.blocked} bloccate` : ''}`} actions={<Link href="/operations/attivita" className="text-xs text-electric hover:underline">Tutte</Link>}>
            {data.tasks.items.length ? (
              <ul className="divide-y divide-slate-100">
                {data.tasks.items.map((t: any) => (
                  <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-16 shrink-0 text-xs font-medium text-slate-500">{t.project?.code}</span>
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    {t.endDate && <span className="tabular text-xs text-slate-500">{fmtDate(t.endDate)}</span>}
                    <Badge tone={statusTone(t.status)}>{TASK_STATUS[t.status] ?? t.status}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="Nessuna attività aperta" />
            )}
          </Card>
        );
      case 'issues':
        return (
          <Card key={k} title="Problematiche aperte" subtitle={`${data.issues.total} aperte${data.issues.safetyOpen != null ? ` · ${data.issues.safetyOpen} segnalazioni di sicurezza da chiudere` : ''}`} actions={<Link href="/operations/problematiche" className="text-xs text-electric hover:underline">Registro</Link>}>
            {data.issues.items.length ? (
              <ul className="divide-y divide-slate-100">
                {data.issues.items.map((t: any) => (
                  <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-16 shrink-0 text-xs font-medium text-slate-500">{t.project?.code}</span>
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    <Badge tone={statusTone(t.severity)}>{t.severity}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="Nessuna problematica aperta" />
            )}
          </Card>
        );
      case 'safety':
        return (
          <Card key={k} title="Sicurezza" subtitle={`Da inizio ${year}`} actions={<Link href="/safety" className="text-xs text-electric hover:underline">Cruscotto</Link>}>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['Infortuni', data.safety.incidents, data.safety.incidents ? 'text-red-600' : 'text-navy'],
                ['Quasi incidenti', data.safety.nearMiss, 'text-navy'],
                ['Non conformità aperte', data.safety.openNc, data.safety.openNc ? 'text-amber-600' : 'text-navy'],
                ['Scadenze superate', data.safety.expired, data.safety.expired ? 'text-red-600' : 'text-navy'],
              ].map(([l, v, c]) => (
                <div key={l as string} className="rounded-md bg-slate-50 px-3 py-2.5">
                  <div className="text-[11px] text-slate-500">{l}</div>
                  <div className={`tabular text-xl font-semibold ${c}`}>{v}</div>
                </div>
              ))}
            </div>
          </Card>
        );
      case 'people':
        return (
          <Card key={k} title="Personale" actions={<Link href="/people" className="text-xs text-electric hover:underline">Dettaglio</Link>}>
            <div className="grid grid-cols-3 gap-3">
              {[
                ['Dipendenti attivi', data.people.active],
                ['Assenti oggi (ferie/permessi)', data.people.onLeave],
                ['Richieste da approvare', data.people.pendingLeaves],
              ].map(([l, v]) => (
                <div key={l as string} className="rounded-md bg-slate-50 px-3 py-2.5">
                  <div className="text-[11px] text-slate-500">{l}</div>
                  <div className="tabular text-xl font-semibold text-navy">{v}</div>
                </div>
              ))}
            </div>
          </Card>
        );
      case 'approvals':
        return (
          <Card key={k} title="Approvazioni in attesa">
            {approvals.length ? (
              approvals.map((a: any) => (
                <LinkRow key={a.key} href={a.href} right={<Badge tone="blue">{a.count}</Badge>}>
                  {a.label}
                </LinkRow>
              ))
            ) : (
              <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Nulla da approvare
              </div>
            )}
          </Card>
        );
    }
    return null;
  };

  const kpis = layout.filter((k) => KPI_KEYS.includes(k));
  const blocks = layout.filter((k) => !KPI_KEYS.includes(k));
  return (
    <>
      <PageHeader
        title={`Buongiorno, ${me.user.firstName}`}
        subtitle={`${me.company?.name}${area ? ` · ${area.label}` : ''} · ${new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`}
        actions={<Button icon={<LayoutGrid className="h-4 w-4" />} onClick={() => setCustom(true)}>Personalizza</Button>}
      />
      {!layout.length && (
        <Card>
          <Empty title="Nessun riquadro selezionato">
            <Button onClick={() => setCustom(true)}>Scegli i riquadri</Button>
          </Empty>
        </Card>
      )}
      {kpis.length > 0 && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{kpis.map(kpi)}</div>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">{blocks.map(block)}</div>
      {custom && <Customize open={custom} onClose={() => setCustom(false)} layout={raw.layout} available={raw.available} />}
    </>
  );
}
