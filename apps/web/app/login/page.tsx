'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { Button, ErrorBox, Field, Input } from '@/components/ui';
import { Logo } from '@/components/logo';

type Step = 'credentials' | 'mfa' | 'password';

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>((params.get('step') as Step) || 'credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [next1, setNext1] = useState('');
  const [next2, setNext2] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const target = params.get('next') && params.get('next')!.startsWith('/') ? params.get('next')! : '/dashboard';

  useEffect(() => setError(null), [step]);

  const finish = async () => {
    qc.clear();
    try {
      sessionStorage.removeItem('veltris.area'); // a ogni accesso si sceglie l'area di lavoro
    } catch {
      /* archiviazione non disponibile */
    }
    const me = await api.get('/auth/me').catch(() => null);
    if (me && !me.companies?.length && me.user?.isSuperAdmin) router.replace('/platform');
    else router.replace(target);
  };
  const after = async (r: { mfaRequired?: boolean; mustChangePassword?: boolean }) => {
    if (r.mfaRequired) return setStep('mfa');
    if (r.mustChangePassword) return setStep('password');
    await finish();
  };
  const run = (fn: () => Promise<void>) => async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      <div className="hidden w-[44%] flex-col justify-between bg-navy p-10 text-white lg:flex">
        <Logo />
        <div>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            One platform.
            <br />
            <span className="text-electric">Total control.</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
            Commesse, cantieri, costi, sicurezza e personale in un unico sistema. Dati separati per azienda, permessi per ruolo, ogni modifica tracciata.
          </p>
        </div>
        <p className="text-xs text-slate-500">© VELTRIS</p>
      </div>
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo light={false} />
          </div>
          {step === 'credentials' && (
            <form onSubmit={run(async () => after(await api.post('/auth/login', { email, password })))} className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold text-navy">Accedi</h2>
                <p className="mt-1 text-sm text-slate-500">Usa le credenziali fornite dall'amministratore della tua azienda.</p>
              </div>
              <Field label="Email">
                <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </Field>
              <Field label="Password">
                <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
              {error ? <ErrorBox error={error} /> : null}
              <Button type="submit" variant="primary" className="w-full" loading={busy}>
                Accedi
              </Button>
            </form>
          )}
          {step === 'mfa' && (
            <form
              onSubmit={run(async () => {
                await api.post('/auth/mfa/verify', { code });
                const me = await api.get('/auth/me');
                await after({ mustChangePassword: me.mustChangePassword });
              })}
              className="space-y-4"
            >
              <div className="flex items-center gap-2 text-navy">
                <ShieldCheck className="h-5 w-5 text-electric" />
                <h2 className="text-xl font-semibold">Verifica in due passaggi</h2>
              </div>
              <p className="text-sm text-slate-500">Inserisci il codice a 6 cifre generato dalla tua app di autenticazione.</p>
              <Field label="Codice">
                <Input inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} required autoFocus className="tracking-[0.4em]" />
              </Field>
              {error ? <ErrorBox error={error} /> : null}
              <Button type="submit" variant="primary" className="w-full" loading={busy}>
                Verifica
              </Button>
            </form>
          )}
          {step === 'password' && (
            <form
              onSubmit={run(async () => {
                if (next1 !== next2) throw new Error('Le due password non coincidono');
                await api.post('/auth/password', { current: password, next: next1 });
                await finish();
              })}
              className="space-y-4"
            >
              <div className="flex items-center gap-2 text-navy">
                <KeyRound className="h-5 w-5 text-electric" />
                <h2 className="text-xl font-semibold">Imposta una nuova password</h2>
              </div>
              <p className="text-sm text-slate-500">Al primo accesso, o dopo un reset, la password temporanea va sostituita.</p>
              <Field label="Password attuale (temporanea)">
                <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
              <Field label="Nuova password" help="Almeno 10 caratteri, con maiuscole, minuscole e numeri.">
                <Input type="password" autoComplete="new-password" value={next1} onChange={(e) => setNext1(e.target.value)} required minLength={10} />
              </Field>
              <Field label="Ripeti la nuova password">
                <Input type="password" autoComplete="new-password" value={next2} onChange={(e) => setNext2(e.target.value)} required />
              </Field>
              {error ? <ErrorBox error={error} /> : null}
              <Button type="submit" variant="primary" className="w-full" loading={busy}>
                Salva e continua
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
