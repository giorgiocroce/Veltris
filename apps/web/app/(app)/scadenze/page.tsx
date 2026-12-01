'use client';
import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, RefreshCw, X } from 'lucide-react';
import { fmtDate } from '@veltris/shared';
import { useArea } from '@/lib/area';
import { api, qs } from '@/lib/api';
import { DEADLINE_TYPES, MODULE_LABELS } from '@/lib/labels';
import { daysLabel } from '@/lib/format';
import { Badge, Button, Card, Confirm, Empty, ErrorBox, PageHeader, Select, Spinner } from '@/components/ui';
import { deadlineTone } from '@/components/widgets';
import { useToast } from '@/components/toast';

function Inner() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [module, setModule] = useState(params.get('module') ?? '');
  const [type, setType] = useState('');
  const [within, setWithin] = useState('90');
  const [dismiss, setDismiss] = useState<any | null>(null);
  const q = useQuery({ queryKey: ['deadlines', module, type, within], queryFn: () => api.get<any[]>(`/deadlines${qs({ module, type, within })}`) });
  const sync = useMutation({
    mutationFn: () => api.post('/deadlines/sync'),
    onSuccess: () => { toast.ok('Scadenzario ricalcolato dai dati correnti'); qc.invalidateQueries({ queryKey: ['deadlines'] }); },
    onError: (e) => toast.error(e),
  });
  const dis = useMutation({
    mutationFn: (id: string) => api.post(`/deadlines/${id}/dismiss`),
    onSuccess: () => { toast.ok('Scadenza archiviata'); setDismiss(null); qc.invalidateQueries({ queryKey: ['deadlines'] }); },
    onError: (e) => { toast.error(e); setDismiss(null); },
  });
  // nello scadenzario compaiono solo le scadenze dell'ufficio in cui si lavora
  const { area } = useArea();
  const mods = area ? area.deadlineModules : ['operations', 'safety', 'people', 'core'];
  const items = (q.data ?? []).filter((d) => mods.includes(d.module));
  const overdue = items.filter((d) => d.daysLeft < 0).length;
  const week = items.filter((d) => d.daysLeft >= 0 && d.daysLeft <= 7).length;
  const types = useMemo(() => [...new Set(items.map((d) => d.type))], [items]);
  const exportCsv = () => {
    const rows = [['Scadenza', 'Tipo', 'Modulo', 'Descrizione', 'Giorni']].concat(items.map((d) => [fmtDate(d.dueDate), DEADLINE_TYPES[d.type] ?? d.type, MODULE_LABELS[d.module] ?? d.module, d.title, String(d.daysLeft)]));
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `scadenzario-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <PageHeader
        title="Scadenzario"
        subtitle="Contratti, formazione, visite mediche, DPI, documenti, DURC, attività e azioni correttive: generate automaticamente dai dati"
        actions={
          <>
            <Button icon={<FileSpreadsheet className="h-4 w-4" />} onClick={exportCsv} disabled={!items.length}>Esporta CSV</Button>
            <Button icon={<RefreshCw className="h-4 w-4" />} loading={sync.isPending} onClick={() => sync.mutate()}>Ricalcola</Button>
          </>
        }
      />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <Select value={within} onChange={(e) => setWithin(e.target.value)} className="w-44">
            <option value="7">Entro 7 giorni</option>
            <option value="30">Entro 30 giorni</option>
            <option value="60">Entro 60 giorni</option>
            <option value="90">Entro 90 giorni</option>
            <option value="365">Entro un anno</option>
          </Select>
          <Select value={module} onChange={(e) => setModule(e.target.value)} className="w-44">
            <option value="">Tutti i moduli</option>
            {mods.map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
          </Select>
          <Select value={type} onChange={(e) => setType(e.target.value)} className="w-52">
            <option value="">Tutti i tipi</option>
            {Object.entries(DEADLINE_TYPES).filter(([k]) => !types.length || types.includes(k) || k === type).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <div className="ml-auto flex gap-2 text-xs">
            <Badge tone="red">{overdue} scadute</Badge>
            <Badge tone="amber">{week} entro 7 giorni</Badge>
            <Badge>{items.length} totali</Badge>
          </div>
        </div>
        {q.isLoading ? (
          <Spinner />
        ) : q.isError ? (
          <div className="p-4"><ErrorBox error={q.error} /></div>
        ) : !items.length ? (
          <Empty title="Nessuna scadenza con questi criteri" />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2">Scadenza</th><th className="px-3 py-2">Tipo</th><th className="px-3 py-2">Descrizione</th><th className="px-3 py-2">Modulo</th><th className="px-3 py-2" /><th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="tabular px-4 py-2">{fmtDate(d.dueDate)}</td>
                  <td className="px-3 py-2">{DEADLINE_TYPES[d.type] ?? d.type}</td>
                  <td className="px-3 py-2">{d.link ? <Link href={d.link} className="text-navy hover:text-electric">{d.title}</Link> : d.title}</td>
                  <td className="px-3 py-2 text-xs text-slate-500">{MODULE_LABELS[d.module] ?? d.module}</td>
                  <td className="px-3 py-2"><Badge tone={deadlineTone(d.daysLeft) as any}>{daysLabel(d.daysLeft)}</Badge></td>
                  <td className="px-3 py-2 text-right">
                    <button title="Archivia" className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => setDismiss(d)}><X className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Confirm open={!!dismiss} title="Archiviare la scadenza?" message="La scadenza non comparirà più nello scadenzario e nelle notifiche. Per chiuderla definitivamente, aggiorna il dato di origine (es. nuovo attestato o nuova visita)." confirmLabel="Archivia" loading={dis.isPending} onConfirm={() => dis.mutate(dismiss.id)} onClose={() => setDismiss(null)} />
    </>
  );
}

export default function DeadlinesPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
