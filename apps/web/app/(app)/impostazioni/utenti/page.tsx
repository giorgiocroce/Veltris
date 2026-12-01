'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldCheck, Trash2, UserCog } from 'lucide-react';
import { fmtDateTime } from '@veltris/shared';
import { api } from '@/lib/api';
import { useCan, useSession } from '@/lib/session';
import { Badge, Button, Card, Confirm, Empty, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { RefSelect } from '@/components/resource';
import { useToast } from '@/components/toast';

function TempPassword({ value, onClose }: { value: string; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="Password temporanea" footer={<Button variant="primary" onClick={onClose}>Ho preso nota</Button>}>
      <p className="text-sm text-slate-600">Comunica questa password all'utente tramite un canale sicuro. Verrà mostrata solo ora; al primo accesso l'utente dovrà sostituirla.</p>
      <div className="mt-3 rounded-md bg-slate-100 px-4 py-3 text-center font-mono text-lg tracking-wider text-navy select-all">{value}</div>
    </Modal>
  );
}

function NewUser({ roles, onClose, onPassword }: { roles: any[]; onClose: () => void; onPassword: (p: string) => void }) {
  const [v, setV] = useState({ email: '', firstName: '', lastName: '', roleId: '', dataScope: 'all', employeeId: null as string | null });
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => api.post('/admin/users', v),
    onSuccess: (r: any) => { qc.invalidateQueries({ queryKey: ['users'] }); onClose(); onPassword(r.temporaryPassword); },
  });
  return (
    <Modal open onClose={onClose} title="Nuovo utente" footer={<><Button onClick={onClose}>Annulla</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>Crea utente</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Nome" required><Input value={v.firstName} onChange={(e) => setV({ ...v, firstName: e.target.value })} /></Field>
        <Field label="Cognome" required><Input value={v.lastName} onChange={(e) => setV({ ...v, lastName: e.target.value })} /></Field>
        <Field label="Email" required className="sm:col-span-2"><Input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Ruolo nell'azienda corrente" required>
          <Select value={v.roleId} onChange={(e) => setV({ ...v, roleId: e.target.value })}>
            <option value="">Seleziona…</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        <Field label="Visibilità dati" help="“Solo assegnate”: vede solo le commesse di cui è responsabile o su cui lavora">
          <Select value={v.dataScope} onChange={(e) => setV({ ...v, dataScope: e.target.value })}>
            <option value="all">Tutte le commesse</option>
            <option value="assigned">Solo commesse assegnate</option>
          </Select>
        </Field>
        <Field label="Collega a dipendente" help="Facoltativo: permette all'utente di vedere la propria scheda" className="sm:col-span-2">
          <RefSelect resource="employees" value={v.employeeId} onChange={(e) => setV({ ...v, employeeId: e })} placeholder="Nessuno" />
        </Field>
      </div>
      {m.error ? <div className="mt-3"><ErrorBox error={m.error} /></div> : null}
    </Modal>
  );
}

function Access({ user, roles, companies, onClose }: { user: any; roles: any[]; companies: any[]; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useSession();
  const [v, setV] = useState({ companyId: companies[0]?.id ?? '', roleId: '', dataScope: 'all' });
  const set = useMutation({
    mutationFn: () => api.post(`/admin/users/${user.id}/memberships`, v),
    onSuccess: () => { toast.ok('Accesso aggiornato'); qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/admin/memberships/${id}`),
    onSuccess: () => { toast.ok('Accesso rimosso'); qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
    onError: (e) => toast.error(e),
  });
  return (
    <Modal open onClose={onClose} title={`Accessi di ${user.firstName} ${user.lastName}`}>
      <div className="space-y-4">
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {user.memberships.map((m: any) => (
            <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="flex-1">{m.company.name}</span>
              <Badge tone="blue">{m.role.name}</Badge>
              {m.dataScope === 'assigned' && <Badge>solo assegnate</Badge>}
              {!(user.id === me.user.id && m.company.id === me.company?.id) && (
                <button title="Rimuovi accesso" className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => remove.mutate(m.id)}>
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="rounded-md bg-slate-50 p-3">
          <div className="mb-2 text-sm font-medium text-navy">Aggiungi o modifica accesso</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Azienda">
              <Select value={v.companyId} onChange={(e) => setV({ ...v, companyId: e.target.value })}>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Ruolo">
              <Select value={v.roleId} onChange={(e) => setV({ ...v, roleId: e.target.value })}>
                <option value="">Seleziona…</option>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </Field>
            <Field label="Visibilità">
              <Select value={v.dataScope} onChange={(e) => setV({ ...v, dataScope: e.target.value })}>
                <option value="all">Tutte</option>
                <option value="assigned">Solo assegnate</option>
              </Select>
            </Field>
          </div>
          {set.error ? <div className="mt-2"><ErrorBox error={set.error} /></div> : null}
          <div className="mt-3 flex justify-end"><Button variant="primary" loading={set.isPending} disabled={!v.roleId || !v.companyId} onClick={() => set.mutate()}>Salva accesso</Button></div>
        </div>
      </div>
    </Modal>
  );
}

export default function UsersPage() {
  const can = useCan();
  const me = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [access, setAccess] = useState<any | null>(null);
  const [pwd, setPwd] = useState<string | null>(null);
  const [reset, setReset] = useState<any | null>(null);
  const [toggle, setToggle] = useState<any | null>(null);
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get<any[]>('/admin/users') });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<any[]>('/admin/roles') });
  const companies = useQuery({ queryKey: ['companies'], queryFn: () => api.get<any[]>('/admin/companies'), enabled: can('core.company.view') });
  const resetM = useMutation({ mutationFn: (id: string) => api.post(`/admin/users/${id}/reset-password`), onSuccess: (r: any) => { setReset(null); setPwd(r.temporaryPassword); }, onError: (e) => { toast.error(e); setReset(null); } });
  const toggleM = useMutation({
    mutationFn: (u: any) => api.patch(`/admin/users/${u.id}`, { status: u.status === 'active' ? 'disabled' : 'active' }),
    onSuccess: () => { toast.ok('Stato utente aggiornato'); setToggle(null); qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: (e) => { toast.error(e); setToggle(null); },
  });
  const companyList = companies.data ?? me.companies.map((c) => ({ id: c.id, name: c.name }));
  return (
    <>
      <PageHeader
        title="Utenti"
        subtitle="Gli utenti accedono con email e password; ogni accesso a un'azienda ha un ruolo e una visibilità sui dati"
        actions={can('core.user.create') && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)} disabled={!roles.data}>Nuovo utente</Button>}
      />
      <Card padded={false}>
        {users.isLoading ? (
          <Spinner />
        ) : users.isError ? (
          <div className="p-4"><ErrorBox error={users.error} /></div>
        ) : !users.data?.length ? (
          <Empty />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2">Utente</th><th className="px-3 py-2">Accessi</th><th className="px-3 py-2">Sicurezza</th><th className="px-3 py-2">Ultimo accesso</th><th className="px-3 py-2">Stato</th><th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {users.data.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100">
                    <td className="px-4 py-2">
                      <div className="font-medium text-navy">{u.lastName} {u.firstName}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col gap-1">
                        {u.memberships.map((m: any) => (
                          <span key={m.id} className="text-xs"><span className="text-slate-500">{m.company.name}:</span> <b className="font-medium text-slate-700">{m.role.name}</b>{m.dataScope === 'assigned' && <span className="text-slate-400"> (solo assegnate)</span>}</span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2">{u.mfaEnabled ? <Badge tone="green"><ShieldCheck className="mr-1 h-3 w-3" />2FA attiva</Badge> : <Badge>solo password</Badge>}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'mai'}</td>
                    <td className="px-3 py-2">{u.status === 'active' ? <Badge tone="green">attivo</Badge> : <Badge tone="red">disattivato</Badge>}</td>
                    <td className="px-3 py-2">
                      {can('core.user.update') && (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" icon={<UserCog className="h-3.5 w-3.5" />} onClick={() => setAccess(u)} disabled={!roles.data}>Accessi</Button>
                          <Button size="sm" icon={<KeyRound className="h-3.5 w-3.5" />} onClick={() => setReset(u)}>Reset password</Button>
                          {u.id !== me.user.id && <Button size="sm" variant={u.status === 'active' ? 'danger' : 'secondary'} onClick={() => setToggle(u)}>{u.status === 'active' ? 'Disattiva' : 'Riattiva'}</Button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {creating && roles.data && <NewUser roles={roles.data} onClose={() => setCreating(false)} onPassword={setPwd} />}
      {access && roles.data && <Access user={access} roles={roles.data} companies={companyList} onClose={() => setAccess(null)} />}
      {pwd && <TempPassword value={pwd} onClose={() => setPwd(null)} />}
      <Confirm open={!!reset} title="Reimpostare la password?" message={`Verrà generata una nuova password temporanea per ${reset?.email}. La password attuale smetterà di funzionare.`} confirmLabel="Reimposta" loading={resetM.isPending} onConfirm={() => resetM.mutate(reset.id)} onClose={() => setReset(null)} />
      <Confirm open={!!toggle} danger={toggle?.status === 'active'} title={toggle?.status === 'active' ? 'Disattivare l’utente?' : 'Riattivare l’utente?'} message={toggle?.status === 'active' ? `${toggle?.email} non potrà più accedere. I dati che ha inserito restano invariati.` : `${toggle?.email} potrà di nuovo accedere.`} confirmLabel={toggle?.status === 'active' ? 'Disattiva' : 'Riattiva'} loading={toggleM.isPending} onConfirm={() => toggleM.mutate(toggle)} onClose={() => setToggle(null)} />
    </>
  );
}
