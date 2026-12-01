'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Badge, Button, Card, ErrorBox, Field, Input, PageHeader } from '@/components/ui';
import { useToast } from '@/components/toast';

function PasswordCard() {
  const toast = useToast();
  const [v, setV] = useState({ current: '', next: '', confirm: '' });
  const m = useMutation({
    mutationFn: async () => {
      if (v.next !== v.confirm) throw new Error('Le due password non coincidono');
      return api.post('/auth/password', { current: v.current, next: v.next });
    },
    onSuccess: () => { toast.ok('Password aggiornata. Le altre sessioni aperte sono state chiuse.'); setV({ current: '', next: '', confirm: '' }); },
  });
  return (
    <Card title="Cambia password">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Field label="Password attuale"><Input type="password" autoComplete="current-password" value={v.current} onChange={(e) => setV({ ...v, current: e.target.value })} required /></Field>
        <Field label="Nuova password" help="Almeno 10 caratteri, con maiuscole, minuscole e numeri."><Input type="password" autoComplete="new-password" value={v.next} onChange={(e) => setV({ ...v, next: e.target.value })} required /></Field>
        <Field label="Ripeti la nuova password"><Input type="password" autoComplete="new-password" value={v.confirm} onChange={(e) => setV({ ...v, confirm: e.target.value })} required /></Field>
        {m.error ? <ErrorBox error={m.error} /> : null}
        <Button type="submit" variant="primary" loading={m.isPending}>Aggiorna password</Button>
      </form>
    </Card>
  );
}

function MfaCard() {
  const me = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [pwd, setPwd] = useState('');
  const start = useMutation({ mutationFn: () => api.post('/auth/mfa/setup'), onSuccess: (r: any) => setSetup(r) });
  const enable = useMutation({
    mutationFn: () => api.post('/auth/mfa/enable', { code }),
    onSuccess: () => { toast.ok('Verifica in due passaggi attivata'); setSetup(null); setCode(''); qc.invalidateQueries({ queryKey: ['me'] }); },
  });
  const disable = useMutation({
    mutationFn: () => api.post('/auth/mfa/disable', { password: pwd }),
    onSuccess: () => { toast.ok('Verifica in due passaggi disattivata'); setPwd(''); qc.invalidateQueries({ queryKey: ['me'] }); },
  });
  return (
    <Card title="Verifica in due passaggi (2FA)" actions={me.user.mfaEnabled ? <Badge tone="green">attiva</Badge> : <Badge>non attiva</Badge>}>
      {me.user.mfaEnabled ? (
        <form onSubmit={(e) => { e.preventDefault(); disable.mutate(); }} className="space-y-3">
          <p className="text-sm text-slate-600">A ogni accesso, dopo la password, ti viene chiesto il codice generato dall'app di autenticazione.</p>
          <Field label="Per disattivarla, conferma la password"><Input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} required /></Field>
          {disable.error ? <ErrorBox error={disable.error} /> : null}
          <Button type="submit" variant="danger" icon={<ShieldOff className="h-4 w-4" />} loading={disable.isPending}>Disattiva 2FA</Button>
        </form>
      ) : setup ? (
        <form onSubmit={(e) => { e.preventDefault(); enable.mutate(); }} className="space-y-3">
          <p className="text-sm text-slate-600">1. Inquadra il codice QR con un'app di autenticazione (Google Authenticator, Microsoft Authenticator, 1Password…).</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="Codice QR per l'app di autenticazione" className="h-44 w-44 rounded-md border border-slate-200" />
          <p className="text-xs text-slate-500">Oppure inserisci a mano la chiave: <span className="select-all font-mono">{setup.secret}</span></p>
          <Field label="2. Inserisci il codice a 6 cifre mostrato dall'app"><Input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} required className="w-40 tracking-[0.3em]" /></Field>
          {enable.error ? <ErrorBox error={enable.error} /> : null}
          <div className="flex gap-2">
            <Button onClick={() => setSetup(null)}>Annulla</Button>
            <Button type="submit" variant="primary" loading={enable.isPending}>Attiva</Button>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Proteggi l'account con un secondo fattore: anche se qualcuno conoscesse la password, senza il telefono non potrebbe accedere.</p>
          {start.error ? <ErrorBox error={start.error} /> : null}
          <Button variant="primary" icon={<ShieldCheck className="h-4 w-4" />} loading={start.isPending} onClick={() => start.mutate()}>Configura 2FA</Button>
        </div>
      )}
    </Card>
  );
}

export default function ProfilePage() {
  const me = useSession();
  return (
    <>
      <PageHeader title="Profilo e sicurezza" subtitle={`${me.user.firstName} ${me.user.lastName} · ${me.user.email}`} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Il tuo accesso">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Azienda</dt><dd>{me.company?.name}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Ruolo</dt><dd>{me.role?.name}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Visibilità dati</dt><dd>{me.dataScope === 'assigned' ? 'Solo commesse assegnate' : 'Tutte le commesse'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Moduli</dt><dd>{me.modules.filter((m) => m !== 'core').join(', ') || '—'}</dd></div>
            {me.employeeId && <div className="flex justify-between"><dt className="text-slate-500">Scheda dipendente</dt><dd><Link className="text-electric hover:underline" href={`/people/dipendenti/${me.employeeId}`}>Apri</Link></dd></div>}
          </dl>
        </Card>
        <MfaCard />
        <PasswordCard />
      </div>
    </>
  );
}
