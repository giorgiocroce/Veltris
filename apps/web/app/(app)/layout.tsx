'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useMeQuery } from '@/lib/session';
import { AppShell, FullPageSpinner } from '@/components/shell';
import { Button } from '@/components/ui';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const me = useMeQuery();
  const router = useRouter();
  const d = me.data;
  const redirect = !d ? null : d.mfaRequired ? '/login?step=mfa' : d.mustChangePassword ? '/login?step=password' : !d.companies.length && d.user.isSuperAdmin ? '/platform' : null;
  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);
  if (me.isLoading || redirect) return <FullPageSpinner />;
  if (me.isError || !d) return <FullPageSpinner />;
  if (!d.companies.length)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-slate-600">Il tuo utente non è associato a nessuna azienda. Contatta l'amministratore.</p>
        <Button onClick={() => fetch('/api/auth/logout', { method: 'POST', headers: { 'x-veltris-csrf': '1' } }).then(() => (location.href = '/login'))}>Esci</Button>
      </div>
    );
  return <AppShell me={d}>{children}</AppShell>;
}
