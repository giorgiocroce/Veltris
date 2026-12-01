'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, Plus } from 'lucide-react';
import { fmtDateTime } from '@veltris/shared';
import { api } from '@/lib/api';
import { useMeQuery } from '@/lib/session';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, PageHeader, Spinner } from '@/components/ui';
import { Logo } from '@/components/logo';
import { useToast } from '@/components/toast';

function NewTenant({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState({ tenantName: '', companyName: '', vatNumber: '', email: '', firstName: '', lastName: '', password: '' });
  const m = useMutation({
    mutationFn: () => api.post('/platform/tenants', { tenantName: v.tenantName, companyName: v.companyName, vatNumber: v.vatNumber || undefined, admin: { email: v.email, firstName: v.firstName, lastName: v.lastName, password: v.password } }),
    onSuccess: () => { toast.ok('Cliente creato con ruoli standard e amministratore'); qc.invalidateQueries({ queryKey: ['tenants'] }); onClose(); },
  });
  const f = (k: keyof typeof v, l: string, type = 'text', help?: string) => (
    <Field label={l} required={k !== 'vatNumber'} help={help}><Input type={type} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>
  );
  return (
    <Modal open onClose={onClose} title="Nuovo cliente (tenant)" footer={<><Button onClick={onClose}>Annulla</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>Crea</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {f('tenantName', 'Nome del gruppo / cliente')}
        {f('companyName', 'Prima azienda')}
        {f('vatNumber', 'Partita IVA')}
        <div />
        {f('firstName', 'Nome amministratore')}
        {f('lastName', 'Cognome amministratore')}
        {f('email', 'Email amministratore', 'email')}
        {f('password', 'Password iniziale', 'password', "Almeno 10 caratteri; l'amministratore dovrà cambiarla al primo accesso")}
      </div>
      {m.error ? <div className="mt-3"><ErrorBox error={m.error} /></div> : null}
    </Modal>
  );
}

/** Console del gestore della piattaforma: elenco clienti e attivazione di nuovi tenant. Non dà accesso ai dati dei clienti. */
export default function PlatformPage() {
  const me = useMeQuery();
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ['tenants'], queryFn: () => api.get<any[]>('/platform/tenants'), enabled: !!me.data?.user.isSuperAdmin });
  if (me.isLoading) return <Spinner />;
  if (!me.data?.user.isSuperAdmin) return <div className="p-10 text-center text-sm text-slate-600">Area riservata al gestore della piattaforma.</div>;
  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center justify-between bg-navy px-6">
        <div className="flex items-center gap-3"><Logo /><span className="text-xs text-slate-400">Console piattaforma</span></div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-300">{me.data.user.email}</span>
          {me.data.companies.length > 0 && <a href="/dashboard" className="text-sm text-slate-300 hover:text-white">Vai all'applicazione</a>}
          <button className="text-slate-400 hover:text-white" onClick={() => api.post('/auth/logout').finally(() => (location.href = '/login'))} aria-label="Esci"><LogOut className="h-4 w-4" /></button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-6">
        <PageHeader title="Clienti" subtitle="Ogni cliente è un tenant isolato: dati separati a livello di database" actions={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Nuovo cliente</Button>} />
        <Card padded={false}>
          {q.isLoading ? <Spinner /> : q.isError ? <div className="p-4"><ErrorBox error={q.error} /></div> : !q.data?.length ? <Empty /> : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500"><th className="px-4 py-2">Cliente</th><th className="px-3 py-2">Piano</th><th className="px-3 py-2 text-right">Aziende</th><th className="px-3 py-2 text-right">Utenti</th><th className="px-3 py-2">Stato</th><th className="px-3 py-2">Creato</th></tr>
              </thead>
              <tbody>
                {q.data.map((t) => (
                  <tr key={t.id} className="border-b border-slate-100">
                    <td className="px-4 py-2 font-medium text-navy">{t.name}</td>
                    <td className="px-3 py-2">{t.plan}</td>
                    <td className="tabular px-3 py-2 text-right">{t.companies}</td>
                    <td className="tabular px-3 py-2 text-right">{t.users}</td>
                    <td className="px-3 py-2"><Badge tone={t.status === 'active' ? 'green' : 'red'}>{t.status}</Badge></td>
                    <td className="px-3 py-2 text-xs text-slate-500">{fmtDateTime(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </main>
      {open && <NewTenant onClose={() => setOpen(false)} />}
    </div>
  );
}
