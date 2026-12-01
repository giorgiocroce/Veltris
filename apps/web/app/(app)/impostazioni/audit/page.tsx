'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-react';
import { fmtDateTime, getResource } from '@veltris/shared';
import { api, qs } from '@/lib/api';
import { useCan } from '@/lib/session';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { useToast } from '@/components/toast';

const ACTIONS: Record<string, string> = { create: 'Creazione', update: 'Modifica', delete: 'Eliminazione', approve: 'Approvazione', reject: 'Rifiuto', login: 'Accesso', login_failed: 'Accesso fallito', logout: 'Uscita', export: 'Esportazione', upload: 'Caricamento', download: 'Download', import: 'Importazione', import_revert: 'Annullo import', password_change: 'Cambio password', password_reset: 'Reset password', mfa_enabled: '2FA attivata', mfa_disabled: '2FA disattivata', membership_set: 'Accesso assegnato', membership_removed: 'Accesso rimosso', role_reset: 'Ruolo ripristinato', new_version: 'Nuova versione' };
const TONE: Record<string, any> = { delete: 'red', login_failed: 'red', create: 'green', approve: 'green', update: 'blue' };

export default function AuditPage() {
  const can = useCan();
  const toast = useToast();
  const [f, setF] = useState({ user: '', action: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<any | null>(null);
  const q = useQuery({ queryKey: ['audit', f, page], queryFn: () => api.get(`/admin/audit${qs({ ...f, page })}`), placeholderData: (p) => p });
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.pageSize)) : 1;
  const set = (k: string, v: string) => { setF((s) => ({ ...s, [k]: v })); setPage(1); };
  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Registro non modificabile di accessi, modifiche, approvazioni ed esportazioni"
        actions={can('core.audit.export') && <Button icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => api.download(`/admin/audit/export${qs(f)}`).catch(toast.error)}>Esporta Excel</Button>}
      />
      <Card padded={false}>
        <div className="grid grid-cols-1 gap-3 border-b border-slate-100 px-4 py-3 sm:grid-cols-4">
          <Field label="Utente"><Input value={f.user} onChange={(e) => set('user', e.target.value)} placeholder="email…" /></Field>
          <Field label="Azione">
            <Select value={f.action} onChange={(e) => set('action', e.target.value)}>
              <option value="">Tutte</option>
              {Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Dal"><Input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></Field>
          <Field label="Al"><Input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></Field>
        </div>
        {q.isLoading ? (
          <Spinner />
        ) : q.isError ? (
          <div className="p-4"><ErrorBox error={q.error} /></div>
        ) : !q.data.items.length ? (
          <Empty />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2">Data e ora</th><th className="px-3 py-2">Utente</th><th className="px-3 py-2">Azione</th><th className="px-3 py-2">Oggetto</th><th className="px-3 py-2">IP</th>
              </tr>
            </thead>
            <tbody>
              {q.data.items.map((a: any) => (
                <tr key={a.id} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setDetail(a)}>
                  <td className="tabular px-4 py-2 text-xs text-slate-600">{fmtDateTime(a.createdAt)}</td>
                  <td className="px-3 py-2">{a.userEmail ?? 'sistema'}</td>
                  <td className="px-3 py-2"><Badge tone={TONE[a.action] ?? 'slate'}>{ACTIONS[a.action] ?? a.action}</Badge></td>
                  <td className="px-3 py-2 text-slate-600">{getResource(a.entityType)?.label ?? a.entityType}</td>
                  <td className="px-3 py-2 text-xs text-slate-400">{a.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-slate-500">
          <span>{q.data?.total?.toLocaleString('it-IT') ?? 0} eventi</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} icon={<ChevronLeft className="h-4 w-4" />} />
            <span>Pagina {page} di {pages}</span>
            <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} icon={<ChevronRight className="h-4 w-4" />} />
          </div>
        </div>
      </Card>
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Dettaglio evento" size="lg">
        {detail && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><span className="text-slate-500">Quando:</span> {fmtDateTime(detail.createdAt)}</div>
              <div><span className="text-slate-500">Utente:</span> {detail.userEmail ?? 'sistema'}</div>
              <div><span className="text-slate-500">Azione:</span> {ACTIONS[detail.action] ?? detail.action}</div>
              <div><span className="text-slate-500">Oggetto:</span> {detail.entityType} {detail.entityId}</div>
              <div><span className="text-slate-500">IP:</span> {detail.ip ?? '—'}</div>
              <div className="truncate"><span className="text-slate-500">Browser:</span> {detail.userAgent ?? '—'}</div>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <div className="mb-1 text-xs font-medium text-slate-500">Prima</div>
                <pre className="max-h-80 overflow-auto rounded-md bg-slate-50 p-2 text-[11px]">{detail.before ? JSON.stringify(detail.before, null, 2) : '—'}</pre>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-slate-500">Dopo</div>
                <pre className="max-h-80 overflow-auto rounded-md bg-slate-50 p-2 text-[11px]">{detail.after ? JSON.stringify(detail.after, null, 2) : '—'}</pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
