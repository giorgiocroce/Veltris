'use client';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ACTIONS, MODULES, PERMISSION_RESOURCES, Action } from '@veltris/shared';
import { api } from '@/lib/api';
import { useCan } from '@/lib/session';
import { Badge, Button, Card, Confirm, cx, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { useToast } from '@/components/toast';

const ACTION_KEYS = Object.keys(ACTIONS) as Action[];

function NewRole({ roles, onClose, onCreated }: { roles: any[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [copyFrom, setCopyFrom] = useState('');
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => api.post('/admin/roles', { name, description: description || undefined, copyFrom: copyFrom || undefined }),
    onSuccess: (r: any) => { qc.invalidateQueries({ queryKey: ['roles'] }); onCreated(r.id); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title="Nuovo ruolo" size="sm" footer={<><Button onClick={onClose}>Annulla</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>Crea</Button></>}>
      <div className="space-y-3">
        <Field label="Nome" required><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Descrizione"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Parti dai permessi di" help="Facoltativo: potrai modificarli subito dopo">
          <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
            <option value="">Nessun permesso</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        {m.error ? <ErrorBox error={m.error} /> : null}
      </div>
    </Modal>
  );
}

/** Matrice ruoli × permessi: righe = funzionalità per modulo, colonne = azioni. */
export default function RolesPage() {
  const can = useCan();
  const qc = useQueryClient();
  const toast = useToast();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<any[]>('/admin/roles') });
  const [sel, setSel] = useState<string | null>(null);
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const role = roles.data?.find((r) => r.id === sel) ?? roles.data?.[0];
  useEffect(() => { if (role) setPerms(new Set(role.permissions)); }, [role?.id, role?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = useMemo(() => !!role && (role.permissions.length !== perms.size || role.permissions.some((p: string) => !perms.has(p))), [role, perms]);
  const locked = !can('core.role.update') || role?.key === 'company_admin';
  const done = (msg: string) => { toast.ok(msg); qc.invalidateQueries({ queryKey: ['roles'] }); qc.invalidateQueries({ queryKey: ['me'] }); };
  const save = useMutation({ mutationFn: () => api.patch(`/admin/roles/${role.id}`, { permissions: [...perms], version: role.version }), onSuccess: () => done('Permessi salvati: valgono dal prossimo caricamento di pagina degli utenti'), onError: (e) => toast.error(e) });
  const reset = useMutation({ mutationFn: () => api.post(`/admin/roles/${role.id}/reset`), onSuccess: () => { setConfirmReset(false); done('Permessi standard ripristinati'); }, onError: (e) => { toast.error(e); setConfirmReset(false); } });
  const del = useMutation({ mutationFn: () => api.del(`/admin/roles/${role.id}`), onSuccess: () => { setConfirmDelete(false); setSel(null); done('Ruolo eliminato'); }, onError: (e) => { toast.error(e); setConfirmDelete(false); } });
  const toggle = (code: string) => setPerms((s) => { const n = new Set(s); n.has(code) ? n.delete(code) : n.add(code); return n; });
  const toggleRow = (codes: string[]) => setPerms((s) => { const n = new Set(s); const all = codes.every((c) => n.has(c)); codes.forEach((c) => (all ? n.delete(c) : n.add(c))); return n; });

  if (roles.isLoading) return <Spinner />;
  if (roles.isError) return <ErrorBox error={roles.error} />;
  return (
    <>
      <PageHeader
        title="Ruoli e permessi"
        subtitle="I permessi sono definiti per modulo, funzionalità e azione; i ruoli standard si possono personalizzare e ripristinare"
        actions={can('core.role.create') && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>Nuovo ruolo</Button>}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
        <Card padded={false}>
          <ul className="py-1">
            {roles.data!.map((r) => (
              <li key={r.id}>
                <button onClick={() => setSel(r.id)} className={cx('flex w-full items-center justify-between px-3 py-2 text-left text-sm', r.id === role?.id ? 'bg-electric-50 font-medium text-electric' : 'hover:bg-slate-50')}>
                  <span>{r.name}</span>
                  <span className="text-xs text-slate-400">{r.users} utenti</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {role && (
          <Card
            title={<span className="flex items-center gap-2">{role.name} {role.isSystem ? <Badge>standard</Badge> : <Badge tone="blue">personalizzato</Badge>}</span>}
            subtitle={role.description}
            actions={
              <>
                {role.isSystem && can('core.role.update') && role.key !== 'company_admin' && <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setConfirmReset(true)}>Ripristina standard</Button>}
                {!role.isSystem && can('core.role.delete') && <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmDelete(true)}>Elimina</Button>}
                {!locked && <Button size="sm" variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>Salva permessi</Button>}
              </>
            }
            padded={false}
          >
            {role.key === 'company_admin' && <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-600"><Lock className="h-3.5 w-3.5" /> Il Company Admin ha sempre tutti i permessi, così che qualcuno possa sempre amministrare l'azienda.</div>}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <th className="px-4 py-2 text-left">Funzionalità</th>
                    {ACTION_KEYS.map((a) => <th key={a} className="px-2 py-2 text-center">{ACTIONS[a]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(MODULES) as (keyof typeof MODULES)[]).map((m) => (
                    <FragmentRows key={m} label={MODULES[m]}>
                      {PERMISSION_RESOURCES.filter((r) => r.module === m).map((r) => {
                        const codes = r.actions.map((a) => `${r.module}.${r.resource}.${a}`);
                        return (
                          <tr key={r.resource} className="border-b border-slate-100 hover:bg-slate-50/60">
                            <td className="px-4 py-1.5">
                              <button disabled={locked} onClick={() => toggleRow(codes)} className="text-left text-slate-700 enabled:hover:text-electric">{r.label}</button>
                            </td>
                            {ACTION_KEYS.map((a) => {
                              const code = `${r.module}.${r.resource}.${a}`;
                              return (
                                <td key={a} className="px-2 py-1.5 text-center">
                                  {r.actions.includes(a) ? <input type="checkbox" checked={perms.has(code)} disabled={locked} onChange={() => toggle(code)} aria-label={`${r.label}: ${ACTIONS[a]}`} /> : <span className="text-slate-200">·</span>}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </FragmentRows>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
      {creating && <NewRole roles={roles.data!} onClose={() => setCreating(false)} onCreated={setSel} />}
      <Confirm open={confirmReset} title="Ripristinare i permessi standard?" message="Le personalizzazioni di questo ruolo andranno perse." confirmLabel="Ripristina" loading={reset.isPending} onConfirm={() => reset.mutate()} onClose={() => setConfirmReset(false)} />
      <Confirm open={confirmDelete} danger title="Eliminare il ruolo?" message="Il ruolo può essere eliminato solo se non è assegnato ad alcun utente." confirmLabel="Elimina" loading={del.isPending} onConfirm={() => del.mutate()} onClose={() => setConfirmDelete(false)} />
    </>
  );
}

function FragmentRows({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <tr className="bg-navy/[0.03]">
        <td colSpan={ACTION_KEYS.length + 1} className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-navy">{label}</td>
      </tr>
      {children}
    </>
  );
}
