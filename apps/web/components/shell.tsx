'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Bell, Building2, CalendarClock, CalendarRange, ChevronDown, FolderOpen, GraduationCap, HardHat, Landmark, LayoutDashboard, LineChart, LogOut, Menu, Search, Settings, ShieldCheck, User, Users, Wallet, X } from 'lucide-react';
import { fmtDateTime } from '@veltris/shared';
import { api, setCompanyId } from '@/lib/api';
import { Me, SessionContext } from '@/lib/session';
import { AREAS, AreaContext, AreaKey, areaGroups, areaHome, areaIncludes, areaOfPath, availableAreas, loadArea, saveArea, useArea } from '@/lib/area';
import { cx, Spinner } from './ui';
import { Logo } from './logo';

const ICONS: Record<string, any> = { HardHat, Landmark, ShieldCheck, Users, LineChart, FolderOpen, Settings, Wallet, GraduationCap, CalendarRange };

function useOutside(ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, close]);
}

function Sidebar({ me, onNavigate }: { me: Me; onNavigate?: () => void }) {
  const path = usePathname();
  const perms = useMemo(() => new Set(me.permissions), [me.permissions]);
  const { area, areas, setArea } = useArea();
  const groups = areaGroups(area, perms);
  const activeGroup = groups.find((g) => g.items.some((i) => path === i.href || path.startsWith(i.href + '/')))?.key;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const isOpen = (k: string) => open[k] ?? true;
  const AreaIcon = area ? ICONS[area.icon] ?? FolderOpen : FolderOpen;
  const link = (href: string, label: ReactNode, exact = false) => {
    const active = exact ? path === href : path === href || path.startsWith(href + '/');
    return (
      <Link href={href} onClick={onNavigate} className={cx('block rounded-md py-1.5 pl-9 pr-2 text-[13px] transition-colors', active ? 'bg-electric/15 font-medium text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-100')}>
        {label}
      </Link>
    );
  };
  return (
    <nav className="flex h-full flex-col bg-navy">
      {/* Ogni ufficio si presenta come un'applicazione a sé: nome e icona dell'ufficio al posto del marchio generico */}
      <div className="flex h-14 items-center gap-2.5 border-b border-white/10 px-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-electric text-white">
          <AreaIcon className="h-4.5 w-4.5 h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-semibold text-white">{area?.label ?? 'VELTRIS'}</span>
          <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">Veltris</span>
        </span>
      </div>
      <div className="pt-3" />
      <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
        <Link href="/dashboard" onClick={onNavigate} className={cx('flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm', path === '/dashboard' ? 'bg-electric text-white' : 'text-slate-300 hover:bg-white/5')}>
          <LayoutDashboard className="h-4 w-4" /> Home
        </Link>
        <Link href="/scadenze" onClick={onNavigate} className={cx('flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm', path === '/scadenze' ? 'bg-electric text-white' : 'text-slate-300 hover:bg-white/5')}>
          <CalendarClock className="h-4 w-4" /> Scadenze
        </Link>
        <div className="pt-2" />
        {groups.map((g) => {
          const Icon = ICONS[g.icon] ?? FolderOpen;
          return (
            <div key={g.key}>
              <button onClick={() => setOpen((o) => ({ ...o, [g.key]: !isOpen(g.key) }))} className={cx('flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm', g.key === activeGroup ? 'text-white' : 'text-slate-300 hover:bg-white/5')}>
                <Icon className={cx('h-4 w-4', g.key === activeGroup && 'text-electric')} />
                <span className="flex-1 text-left">{g.label}</span>
                <ChevronDown className={cx('h-3.5 w-3.5 text-slate-500 transition-transform', isOpen(g.key) && 'rotate-180')} />
              </button>
              {isOpen(g.key) && <div className="mb-1 space-y-px">{g.items.map((i) => <div key={i.href}>{link(i.href, i.label, ['/finance', '/safety', '/people', '/intelligence'].includes(i.href))}</div>)}</div>}
            </div>
          );
        })}
      </div>
      {areas.length > 1 && (
        <div className="border-t border-white/10 px-2 py-2">
          <button onClick={() => { setArea(null); onNavigate?.(); }} className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white">
            <ArrowLeftRight className="h-4 w-4" /> Cambia ufficio
          </button>
        </div>
      )}
      <div className="border-t border-white/10 px-4 py-3 text-[11px] text-slate-500">
        {me.tenant}
        <br />
        Ruolo: {me.role?.name}
        {me.dataScope === 'assigned' && ' · solo commesse assegnate'}
      </div>
    </nav>
  );
}

function GlobalSearch() {
  const { area } = useArea();
  const [q, setQ] = useState('');
  const [deb, setDeb] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useOutside(box, () => setOpen(false));
  useEffect(() => {
    const t = setTimeout(() => setDeb(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const res = useQuery({
    queryKey: ['search', deb, area?.key],
    queryFn: () => api.get<any[]>(`/search?q=${encodeURIComponent(deb)}`),
    enabled: deb.length >= 2,
    // la ricerca resta dentro l'ufficio: solo risultati che portano a pagine dell'ufficio
    select: (groups) => (area ? groups.map((g: any) => ({ ...g, items: g.items.filter((i: any) => areaIncludes(area, i.href.split('?')[0])) })).filter((g: any) => g.items.length) : groups),
  });
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
      <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={area ? `Cerca in ${area.label}…` : 'Cerca commesse, fornitori, dipendenti, documenti…'} className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-electric focus:bg-white focus:outline-none focus:ring-2 focus:ring-electric/20" />
      {open && deb.length >= 2 && (
        <div className="absolute z-40 mt-1 max-h-[70vh] w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-xl">
          {res.isLoading ? (
            <div className="px-3 py-2 text-xs text-slate-500">Ricerca…</div>
          ) : res.data?.length ? (
            res.data.map((g) => (
              <div key={g.key} className="py-1">
                <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{g.label}</div>
                {g.items.map((i: any) => (
                  <button key={i.id} onClick={() => { setOpen(false); setQ(''); router.push(i.href); }} className="block w-full px-3 py-1.5 text-left text-sm hover:bg-electric-50">
                    <span className="text-navy">{i.title}</span>
                    {i.subtitle && <span className="ml-2 text-xs text-slate-400">{i.subtitle}</span>}
                  </button>
                ))}
              </div>
            ))
          ) : (
            <div className="px-3 py-2 text-xs text-slate-500">Nessun risultato per “{deb}”</div>
          )}
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const router = useRouter();
  useOutside(box, () => setOpen(false));
  const n = useQuery({ queryKey: ['notifications'], queryFn: () => api.get<{ items: any[]; unread: number }>('/notifications'), refetchInterval: 60_000 });
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const read = useMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const unread = n.data?.unread ?? 0;
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-md p-2 text-slate-500 hover:bg-slate-100" aria-label="Notifiche">
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-electric px-1 text-[10px] font-semibold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-96 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <span className="text-sm font-semibold text-navy">Notifiche</span>
            {unread > 0 && (
              <button className="text-xs text-electric hover:underline" onClick={() => readAll.mutate()}>
                Segna tutte come lette
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {!n.data?.items.length ? (
              <div className="px-3 py-6 text-center text-xs text-slate-500">Nessuna notifica</div>
            ) : (
              n.data.items.map((x) => (
                <button
                  key={x.id}
                  onClick={() => { if (!x.readAt) read.mutate(x.id); if (x.link) { setOpen(false); router.push(x.link); } }}
                  className={cx('block w-full border-b border-slate-50 px-3 py-2 text-left hover:bg-slate-50', !x.readAt && 'bg-electric-50/60')}
                >
                  <div className="text-sm font-medium text-navy">{x.title}</div>
                  {x.body && <div className="mt-0.5 text-xs text-slate-600">{x.body}</div>}
                  <div className="mt-1 text-[11px] text-slate-400">{fmtDateTime(x.createdAt)}</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function CompanySwitcher({ me }: { me: Me }) {
  const qc = useQueryClient();
  const router = useRouter();
  if (me.companies.length <= 1) return <div className="hidden items-center gap-2 text-sm text-slate-600 md:flex"><Building2 className="h-4 w-4 text-slate-400" />{me.company?.name}</div>;
  return (
    <div className="hidden items-center gap-2 md:flex">
      <Building2 className="h-4 w-4 text-slate-400" />
      <select
        value={me.company?.id}
        onChange={(e) => {
          setCompanyId(e.target.value);
          saveArea(me.user.id, e.target.value, null);
          qc.clear();
          router.push('/dashboard');
          router.refresh();
        }}
        className="h-8 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-700 focus:border-electric focus:outline-none"
        aria-label="Azienda"
      >
        {me.companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function UserMenu({ me }: { me: Me }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  useOutside(box, () => setOpen(false));
  const logout = async () => {
    await api.post('/auth/logout').catch(() => null);
    try {
      sessionStorage.removeItem('veltris.area');
    } catch {
      /* archiviazione non disponibile */
    }
    qc.clear();
    location.href = '/login';
  };
  const initials = `${me.user.firstName[0] ?? ''}${me.user.lastName[0] ?? ''}`.toUpperCase();
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-slate-100">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-xs font-semibold text-white">{initials}</span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-medium text-navy">{me.user.firstName} {me.user.lastName}</span>
          <span className="block text-[11px] text-slate-500">{me.role?.name}</span>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-56 rounded-md border border-slate-200 bg-white py-1 text-sm shadow-xl">
          <div className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">{me.user.email}</div>
          <Link href="/profilo" onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50">
            <User className="h-4 w-4 text-slate-400" /> Profilo e sicurezza
          </Link>
          {me.employeeId && (
            <Link href={`/people/dipendenti/${me.employeeId}`} onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50">
              <Users className="h-4 w-4 text-slate-400" /> La mia scheda
            </Link>
          )}
          {['core.company.view', 'core.user.view', 'core.role.view', 'core.audit.view'].some((c) => me.permissions.includes(c)) && (
            <Link href={['/impostazioni/utenti', '/impostazioni/ruoli', '/impostazioni/azienda', '/impostazioni/audit'][['core.user.view', 'core.role.view', 'core.company.view', 'core.audit.view'].findIndex((c) => me.permissions.includes(c))]} onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50">
              <Settings className="h-4 w-4 text-slate-400" /> Impostazioni
            </Link>
          )}
          {me.user.isSuperAdmin && (
            <Link href="/platform" onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50">
              <Settings className="h-4 w-4 text-slate-400" /> Console piattaforma
            </Link>
          )}
          <button onClick={logout} className="flex w-full items-center gap-2 px-3 py-2 text-red-600 hover:bg-red-50">
            <LogOut className="h-4 w-4" /> Esci
          </button>
        </div>
      )}
    </div>
  );
}

function AreaChooser({ me, areas, onPick }: { me: Me; areas: typeof AREAS; onPick: (k: AreaKey) => void }) {
  return (
    <div className="min-h-screen bg-canvas">
      <header className="flex h-14 items-center justify-between bg-navy px-6">
        <Logo />
        <div className="rounded-md bg-white">
          <UserMenu me={me} />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-10 md:py-16">
        <h1 className="text-2xl font-semibold tracking-tight text-navy md:text-3xl">In quale ufficio vuoi lavorare, {me.user.firstName}?</h1>
        <p className="mt-2 text-sm text-slate-500">
          {me.company?.name} · ruolo {me.role?.name}. Vedi solo gli uffici consentiti dal tuo ruolo; puoi cambiare ufficio in qualsiasi momento dal menu a sinistra.
        </p>
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {areas.map((a) => {
            const Icon = ICONS[a.icon] ?? FolderOpen;
            return (
              <button key={a.key} onClick={() => onPick(a.key)} className="group flex flex-col items-start rounded-lg border border-slate-200 bg-white p-5 text-left shadow-[0_1px_2px_rgba(16,28,50,0.04)] transition hover:border-electric hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-electric/40">
                <span className="flex h-10 w-10 items-center justify-center rounded-md bg-navy text-white group-hover:bg-electric">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="mt-4 text-lg font-semibold text-navy">{a.label}</span>
                <span className="mt-1 text-sm text-slate-500">{a.description}</span>
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
}

export function AppShell({ me, children }: { me: Me; children: ReactNode }) {
  const [mobile, setMobile] = useState(false);
  const path = usePathname();
  const router = useRouter();
  const perms = useMemo(() => new Set(me.permissions), [me.permissions]);
  const areas = useMemo(() => availableAreas(perms), [perms]);
  const [areaKey, setAreaKey] = useState<AreaKey | null | undefined>(undefined);
  useEffect(() => {
    const saved = loadArea(me.user.id, me.company?.id);
    setAreaKey(saved && areas.some((a) => a.key === saved) ? saved : areas.length === 1 ? areas[0].key : null);
  }, [me.user.id, me.company?.id, areas]);
  const setArea = (k: AreaKey | null) => {
    saveArea(me.user.id, me.company?.id, k);
    setAreaKey(k);
  };
  // seguendo un link o un risultato di ricerca verso un'altra area consentita, l'area cambia di conseguenza
  useEffect(() => {
    if (!areaKey) return;
    const current = areas.find((a) => a.key === areaKey);
    if (!current || areaIncludes(current, path)) return;
    const target = areaOfPath(path, areas);
    if (target) setArea(target);
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  const area = areas.find((a) => a.key === areaKey) ?? null;
  if (areaKey === undefined) return <FullPageSpinner />;
  if (!area && areas.length > 0)
    return (
      <SessionContext.Provider value={me}>
        <AreaChooser
          me={me}
          areas={areas}
          onPick={(k) => {
            setArea(k);
            router.push(path === '/dashboard' || path === '/' ? areaHome(AREAS.find((a) => a.key === k)!, perms) : path);
          }}
        />
      </SessionContext.Provider>
    );
  return (
    <SessionContext.Provider value={me}>
    <AreaContext.Provider value={{ area, areas, setArea }}>
      <div className="flex min-h-screen">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">
          <Sidebar me={me} />
        </aside>
        {mobile && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-navy/50" onClick={() => setMobile(false)} />
            <aside className="absolute inset-y-0 left-0 w-64">
              <Sidebar me={me} onNavigate={() => setMobile(false)} />
            </aside>
            <button className="absolute left-64 top-3 ml-2 rounded-md bg-white p-1.5" onClick={() => setMobile(false)} aria-label="Chiudi menu">
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur">
            <button className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMobile(true)} aria-label="Apri menu">
              <Menu className="h-5 w-5" />
            </button>
            <GlobalSearch />
            <div className="ml-auto flex items-center gap-2">
              <CompanySwitcher me={me} />
              <Notifications />
              <UserMenu me={me} />
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1500px] flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </AreaContext.Provider>
    </SessionContext.Provider>
  );
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner />
    </div>
  );
}
