'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileText, Filter, Lock, Plus, Search, Trash2, X, XCircle } from 'lucide-react';
import { FieldDef, RESOURCES, ResourceDef, ResourceKey, relationName, fmtEur, fmtDate, fmtNum, fmtDateTime } from '@veltris/shared';
import { api, qs } from '@/lib/api';
import { useCan, useSession } from '@/lib/session';
import { Badge, Button, Card, Confirm, Empty, ErrorBox, Field, Input, Modal, Select, Spinner, Tabs, Textarea, cx, statusTone } from './ui';
import { useToast } from './toast';
import { DocumentsPanel } from './documents';

const BADGE_FIELDS = new Set(['status', 'severity', 'judgement', 'type', 'kind', 'outcome', 'origin', 'category', 'role']);

export function refTitle(ref: ResourceKey | undefined, obj: any): string {
  if (!ref || !obj) return '';
  return RESOURCES[ref].titleFields
    .map((t) => obj[t])
    .filter((x) => x != null && x !== '')
    .map((x) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(x) ? fmtDate(x) : String(x)))
    .join(' · ');
}

export function renderCell(f: FieldDef, row: any) {
  const v = row[f.name];
  if (f.type === 'ref') return <span className="text-slate-700">{refTitle(f.ref, row[relationName(f.name)]) || <span className="text-slate-300">—</span>}</span>;
  if (v == null || v === '') return <span className="text-slate-300">—</span>;
  switch (f.type) {
    case 'money':
      return <span className="tabular">{fmtEur(v)}</span>;
    case 'number':
    case 'integer':
      return <span className="tabular">{fmtNum(v)}</span>;
    case 'percent':
      return <span className="tabular">{fmtNum(v, 1)}%</span>;
    case 'date':
      return <span className="tabular">{fmtDate(v)}</span>;
    case 'boolean':
      return v ? <Badge tone="green">Sì</Badge> : <Badge>No</Badge>;
    case 'select': {
      const label = f.options?.find((o) => o.value === v)?.label ?? v;
      return BADGE_FIELDS.has(f.name) ? <Badge tone={statusTone(v)}>{label}</Badge> : label;
    }
    default:
      return <span className="line-clamp-1">{String(v)}</span>;
  }
}

const isNumeric = (f: FieldDef) => ['money', 'number', 'integer', 'percent'].includes(f.type);

/** Selettore di riferimento con ricerca (commessa, fornitore, dipendente…). */
export function RefSelect({ resource, value, onChange, params, disabled, placeholder = 'Seleziona…', allowClear = true }: { resource: ResourceKey; value: string | null | undefined; onChange: (v: string | null) => void; params?: Record<string, string | undefined>; disabled?: boolean; placeholder?: string; allowClear?: boolean }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(term), 200);
    return () => clearTimeout(t);
  }, [term]);
  useEffect(() => {
    const h = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const p = params ?? {};
  const options = useQuery({ queryKey: ['options', resource, debounced, p], queryFn: () => api.get<any[]>(`/r/${resource}/options${qs({ q: debounced, ...p })}`), enabled: open });
  const current = useQuery({ queryKey: ['option', resource, value], queryFn: () => api.get<any[]>(`/r/${resource}/options${qs({ id: value })}`), enabled: !!value, staleTime: 300_000 });
  const label = value ? refTitle(resource, current.data?.[0]) || '…' : '';
  return (
    <div ref={box} className="relative">
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className={cx('flex h-9 w-full items-center justify-between rounded-md border border-slate-300 bg-white px-2.5 text-left text-sm focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20 disabled:bg-slate-50 disabled:text-slate-500', !value && 'text-slate-400')}>
        <span className="truncate">{label || placeholder}</span>
        {value && allowClear && !disabled ? (
          <span role="button" tabIndex={-1} onClick={(e) => { e.stopPropagation(); onChange(null); }} className="ml-2 text-slate-400 hover:text-slate-600" aria-label="Svuota">
            <X className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-64 rounded-md border border-slate-200 bg-white shadow-lg">
          <div className="border-b border-slate-100 p-2">
            <Input autoFocus placeholder="Cerca…" value={term} onChange={(e) => setTerm(e.target.value)} className="h-8" />
          </div>
          <div className="max-h-60 overflow-y-auto py-1">
            {options.isLoading ? (
              <div className="px-3 py-2 text-xs text-slate-500">Caricamento…</div>
            ) : options.data?.length ? (
              options.data.map((o) => (
                <button type="button" key={o.id} onClick={() => { onChange(o.id); setOpen(false); }} className={cx('block w-full truncate px-3 py-1.5 text-left text-sm hover:bg-electric-50', o.id === value && 'bg-electric-50 font-medium text-electric')}>
                  {refTitle(resource, o)}
                </button>
              ))
            ) : (
              <div className="px-3 py-2 text-xs text-slate-500">Nessun risultato</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function toFormValue(f: FieldDef, v: any) {
  if (v == null) return f.type === 'boolean' ? false : '';
  if (f.type === 'date') return String(v).slice(0, 10);
  return v;
}

/** Form generato dalla definizione della risorsa: validazione lato server, messaggi per campo, concorrenza ottimistica. */
export function ResourceForm({ def, record, fixed, onSaved, onCancel }: { def: ResourceDef; record?: any; fixed?: Record<string, any>; onSaved: (row: any) => void; onCancel: () => void }) {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const sensitiveOk = can('people.sensitive.view');
  const editing = !!record?.id;
  const readOnly = editing ? !can(`${def.module}.${def.perm}.update`) || record?._locked : !can(`${def.module}.${def.perm}.create`);
  const fields = def.fields.filter((f) => (!f.sensitive || sensitiveOk) && !(fixed && f.name in fixed));
  const [values, setValues] = useState<Record<string, any>>(() => {
    const v: Record<string, any> = {};
    for (const f of def.fields) v[f.name] = toFormValue(f, record ? record[f.name] : fixed?.[f.name] ?? f.default);
    return v;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<unknown>(null);
  const set = (k: string, v: any) => {
    setValues((s) => {
      const n = { ...s, [k]: v };
      // reset dei campi dipendenti (es. sottocommessa quando cambia la commessa)
      for (const f of def.fields) if (f.dependsOn?.field === k && s[k] !== v) n[f.name] = '';
      return n;
    });
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const save = useMutation({
    mutationFn: async () => {
      const body: Record<string, any> = {};
      for (const f of fields) {
        if (f.readOnly) continue;
        body[f.name] = values[f.name];
      }
      if (fixed) Object.assign(body, fixed);
      if (editing) return api.patch(`/r/${def.key}/${record.id}`, { ...body, version: record.version });
      return api.post(`/r/${def.key}`, body);
    },
    onSuccess: (row) => {
      toast.ok(editing ? 'Modifiche salvate' : `${def.label} creato`);
      qc.invalidateQueries({ queryKey: ['list', def.key] });
      qc.invalidateQueries({ queryKey: ['options', def.key] });
      onSaved(row);
    },
    onError: (e: any) => {
      setFormError(e);
      const fe: Record<string, string> = {};
      if (Array.isArray(e?.details)) for (const d of e.details) if (d.field) fe[d.field] = d.message.replace(/^[^:]+: /, '');
      setErrors(fe);
    },
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!readOnly) save.mutate(); }} className="space-y-4">
      {record?._locked && (
        <div className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <Lock className="h-3.5 w-3.5" /> Record approvato o generato automaticamente: in sola lettura.
        </div>
      )}
      {def.note && <p className="rounded-md bg-electric-50 px-3 py-2 text-xs text-slate-600">{def.note}</p>}
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        {fields.map((f) => {
          const dis = readOnly || f.readOnly;
          const wide = f.type === 'textarea';
          const depParam = f.dependsOn ? { [f.dependsOn.param]: values[f.dependsOn.field] || fixed?.[f.dependsOn.field] || undefined } : undefined;
          const depMissing = f.dependsOn && !values[f.dependsOn.field] && !fixed?.[f.dependsOn.field];
          return (
            <Field key={f.name} label={f.label} required={f.required && !f.readOnly} error={errors[f.name]} help={f.help} className={wide ? 'sm:col-span-2' : ''}>
              {f.type === 'ref' ? (
                <RefSelect resource={f.ref!} value={values[f.name] || null} onChange={(v) => set(f.name, v ?? '')} params={depParam} disabled={dis || !!depMissing} placeholder={depMissing ? `Scegli prima ${def.fields.find((x) => x.name === f.dependsOn!.field)?.label.toLowerCase()}` : 'Seleziona…'} />
              ) : f.type === 'select' ? (
                <Select value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} disabled={dis}>
                  {!f.required && <option value="">—</option>}
                  {f.options!.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              ) : f.type === 'boolean' ? (
                <div className="flex h-9 items-center">
                  <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-electric" checked={!!values[f.name]} onChange={(e) => set(f.name, e.target.checked)} disabled={dis} />
                </div>
              ) : f.type === 'textarea' ? (
                <Textarea value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} disabled={dis} rows={3} />
              ) : (
                <Input
                  type={f.type === 'date' ? 'date' : isNumeric(f) ? 'number' : f.type === 'email' ? 'email' : 'text'}
                  step={f.type === 'integer' ? 1 : f.type === 'money' ? 0.01 : 'any'}
                  min={f.min}
                  max={f.max}
                  value={values[f.name] ?? ''}
                  onChange={(e) => set(f.name, e.target.value)}
                  disabled={dis}
                  className={isNumeric(f) ? 'tabular text-right' : ''}
                />
              )}
            </Field>
          );
        })}
      </div>
      {formError ? <ErrorBox error={formError} /> : null}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button type="button" onClick={onCancel}>
          {readOnly ? 'Chiudi' : 'Annulla'}
        </Button>
        {!readOnly && (
          <Button type="submit" variant="primary" loading={save.isPending}>
            {editing ? 'Salva modifiche' : 'Crea'}
          </Button>
        )}
      </div>
    </form>
  );
}

export function HistoryPanel({ resource, id }: { resource: string; id: string }) {
  const q = useQuery({ queryKey: ['history', resource, id], queryFn: () => api.get<any[]>(`/r/${resource}/${id}/history`) });
  const def = RESOURCES[resource as ResourceKey];
  const label = (k: string) => def?.fields.find((f) => f.name === k)?.label ?? k;
  const ACTION: Record<string, string> = { create: 'Creazione', update: 'Modifica', delete: 'Eliminazione', approve: 'Approvazione', reject: 'Rifiuto' };
  if (q.isLoading) return <Spinner />;
  if (!q.data?.length) return <Empty title="Nessuna modifica registrata" />;
  return (
    <ol className="space-y-3">
      {q.data.map((h) => (
        <li key={h.id} className="rounded-md border border-slate-100 px-3 py-2 text-sm">
          <div className="flex justify-between text-xs text-slate-500">
            <span>
              <b className="text-slate-700">{ACTION[h.action] ?? h.action}</b> · {h.userEmail}
            </span>
            <span>{fmtDateTime(h.createdAt)}</span>
          </div>
          {h.action === 'update' && h.after && (
            <ul className="mt-1.5 space-y-0.5 text-xs">
              {Object.keys(h.after).filter((k) => !k.endsWith('ById')).map((k) => (
                <li key={k}>
                  <span className="text-slate-500">{label(k)}:</span> <span className="text-red-600 line-through">{String(h.before?.[k] ?? '—').slice(0, 60)}</span> → <span className="text-emerald-700">{String(h.after[k] ?? '—').slice(0, 60)}</span>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

export function RecordModal({ def, record, fixed, open, onClose }: { def: ResourceDef; record: any | null; fixed?: Record<string, any>; open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<'data' | 'docs' | 'history'>('data');
  const can = useCan();
  const editing = !!record?.id;
  useEffect(() => setTab('data'), [record?.id, open]);
  const full = useQuery({ queryKey: ['record', def.key, record?.id], queryFn: () => api.get(`/r/${def.key}/${record.id}`), enabled: open && editing });
  const title = editing ? `${def.label}: ${def.titleFields.map((t) => (/Date|At$|^date$/.test(t) && record[t] ? fmtDate(record[t]) : record[t])).filter(Boolean).join(' · ')}` : `Nuovo: ${def.label.toLowerCase()}`;
  return (
    <Modal open={open} onClose={onClose} title={title} size="lg">
      {editing && (
        <div className="mb-4">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'data', label: 'Dati' },
              { key: 'docs', label: 'Documenti', hidden: !def.attachable || !can('core.document.view') },
              { key: 'history', label: 'Cronologia' },
            ]}
          />
        </div>
      )}
      {tab === 'data' && (editing && !full.data ? <Spinner /> : <ResourceForm key={full.data?.version ?? 'new'} def={def} record={editing ? full.data : undefined} fixed={fixed} onSaved={onClose} onCancel={onClose} />)}
      {tab === 'docs' && editing && <DocumentsPanel entityType={def.key} entityId={record.id} />}
      {tab === 'history' && editing && <HistoryPanel resource={def.key} id={record.id} />}
    </Modal>
  );
}

interface ResourcePageProps {
  resource: ResourceKey;
  title?: string;
  subtitle?: string;
  /** filtri fissi (es. commessa nella scheda di dettaglio): applicati e precompilati nei nuovi record */
  fixed?: Record<string, string>;
  embedded?: boolean;
  pageSize?: number;
  hideColumns?: string[];
  defaultFilters?: Record<string, string>;
  actions?: React.ReactNode;
}

/** Pagina elenco generica: ricerca, filtri, ordinamento, paginazione, CRUD, approvazioni multiple, esportazione. */
export function ResourcePage({ resource, title, subtitle, fixed, embedded, pageSize = 25, hideColumns = [], defaultFilters = {}, actions }: ResourcePageProps) {
  const def = RESOURCES[resource];
  const can = useCan();
  const me = useSession();
  const toast = useToast();
  const router = useRouter();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' }>(def.defaultSort);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>(defaultFilters);
  const [showFilters, setShowFilters] = useState(Object.keys(defaultFilters).length > 0);
  const [editing, setEditing] = useState<any | null>(null);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<any | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setPage(1), [debouncedQ, filters]);

  const sensitiveOk = can('people.sensitive.view');
  const columns = def.fields.filter((f) => f.list && !(fixed && f.name in fixed) && !hideColumns.includes(f.name) && (!f.sensitive || sensitiveOk));
  const filterFields = def.fields.filter((f) => f.filter && !(fixed && f.name in fixed));
  const params: Record<string, any> = { page, pageSize, sort: sort.field, dir: sort.dir, q: debouncedQ };
  for (const [k, v] of Object.entries({ ...filters, ...(fixed ?? {}) })) if (v) params[`f.${k}`] = v;
  const list = useQuery({ queryKey: ['list', resource, params, me.company?.id], queryFn: () => api.get<{ items: any[]; total: number }>(`/r/${resource}${qs(params)}`), placeholderData: (prev) => prev });

  const perm = (a: string) => can(`${def.module}.${def.perm}.${a}`);
  const del = useMutation({
    mutationFn: (id: string) => api.del(`/r/${resource}/${id}`),
    onSuccess: () => {
      toast.ok('Elemento eliminato');
      setToDelete(null);
      qc.invalidateQueries({ queryKey: ['list', resource] });
    },
    onError: (e) => {
      toast.error(e);
      setToDelete(null);
    },
  });
  const approve = useMutation({
    mutationFn: ({ ids, reject }: { ids: string[]; reject?: boolean }) => api.post(`/r/${resource}/approve`, { ids, reject }),
    onSuccess: (r: any, v) => {
      toast.ok(`${r.count} ${v.reject ? 'rifiutati' : 'approvati'}`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ['list'] });
    },
    onError: (e) => toast.error(e),
  });

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const approvableIds = items.filter((r) => r._approvable).map((r) => r.id);
  const exportUrl = (format: string) => {
    const p: Record<string, any> = { format, sort: sort.field, dir: sort.dir, q: debouncedQ };
    for (const [k, v] of Object.entries({ ...filters, ...(fixed ?? {}) })) if (v) p[`f.${k}`] = v;
    return `/r/${resource}/export${qs(p)}`;
  };
  const doExport = (f: string) => api.download(exportUrl(f)).catch((e) => toast.error(e));
  const activeFilters = Object.values(filters).filter(Boolean).length;
  const openRow = (r: any) => (def.detailPath ? router.push(`${def.detailPath}/${r.id}`) : setEditing(r));

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca…" className="w-52 pl-8" />
      </div>
      {filterFields.length > 0 && (
        <Button icon={<Filter className="h-4 w-4" />} onClick={() => setShowFilters((s) => !s)} variant={showFilters ? 'primary' : 'secondary'}>
          Filtri{activeFilters ? ` (${activeFilters})` : ''}
        </Button>
      )}
      {perm('export') && (
        <div className="flex">
          <Button className="rounded-r-none" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => doExport('xlsx')} title="Esporta in Excel">
            Excel
          </Button>
          <Button className="-ml-px rounded-none" onClick={() => doExport('csv')} title="Esporta in CSV">
            CSV
          </Button>
          <Button className="-ml-px rounded-l-none" icon={<FileText className="h-4 w-4" />} onClick={() => doExport('pdf')} title="Esporta in PDF">
            PDF
          </Button>
        </div>
      )}
      {actions}
      {perm('create') && (
        <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
          Nuovo
        </Button>
      )}
    </div>
  );

  const table = (
    <>
      {showFilters && filterFields.length > 0 && (
        <div className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
          {filterFields.map((f) =>
            f.type === 'date' ? (
              <div key={f.name} className="grid grid-cols-2 gap-2">
                <Field label={`${f.label} dal`}>
                  <Input type="date" value={filters[`${f.name}.from`] ?? ''} onChange={(e) => setFilters((s) => ({ ...s, [`${f.name}.from`]: e.target.value }))} />
                </Field>
                <Field label="al">
                  <Input type="date" value={filters[`${f.name}.to`] ?? ''} onChange={(e) => setFilters((s) => ({ ...s, [`${f.name}.to`]: e.target.value }))} />
                </Field>
              </div>
            ) : (
              <Field key={f.name} label={f.label}>
                {f.type === 'ref' ? (
                  <RefSelect resource={f.ref!} value={filters[f.name] || null} onChange={(v) => setFilters((s) => ({ ...s, [f.name]: v ?? '' }))} placeholder="Tutti" params={f.dependsOn ? { [f.dependsOn.param]: filters[f.dependsOn.field] || fixed?.[f.dependsOn.field] } : undefined} />
                ) : f.type === 'boolean' ? (
                  <Select value={filters[f.name] ?? ''} onChange={(e) => setFilters((s) => ({ ...s, [f.name]: e.target.value }))}>
                    <option value="">Tutti</option>
                    <option value="true">Sì</option>
                    <option value="false">No</option>
                  </Select>
                ) : (
                  <Select value={filters[f.name] ?? ''} onChange={(e) => setFilters((s) => ({ ...s, [f.name]: e.target.value }))}>
                    <option value="">Tutti</option>
                    {f.options?.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ),
          )}
          {activeFilters > 0 && (
            <div className="flex items-end">
              <Button variant="ghost" onClick={() => setFilters({})} icon={<X className="h-4 w-4" />}>
                Azzera filtri
              </Button>
            </div>
          )}
        </div>
      )}
      {selected.size > 0 && (
        <div className="flex items-center gap-3 border-b border-slate-100 bg-electric-50 px-4 py-2 text-sm">
          <span className="font-medium text-navy">{selected.size} selezionati</span>
          <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} loading={approve.isPending} onClick={() => approve.mutate({ ids: [...selected] })}>
            Approva
          </Button>
          {def.approvable?.rejectTo && (
            <Button size="sm" variant="danger" icon={<XCircle className="h-3.5 w-3.5" />} onClick={() => approve.mutate({ ids: [...selected], reject: true })}>
              Rifiuta
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Annulla selezione
          </Button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              {approvableIds.length > 0 && (
                <th className="w-8 px-3 py-2.5">
                  <input type="checkbox" aria-label="Seleziona tutti" checked={approvableIds.every((id) => selected.has(id))} onChange={(e) => setSelected(e.target.checked ? new Set(approvableIds) : new Set())} />
                </th>
              )}
              {columns.map((f) => (
                <th key={f.name} className={cx('px-3 py-2.5', isNumeric(f) && 'text-right')}>
                  {f.type === 'ref' ? (
                    f.label
                  ) : (
                    <button className="inline-flex items-center gap-1 uppercase hover:text-slate-800" onClick={() => setSort((s) => ({ field: f.name, dir: s.field === f.name && s.dir === 'asc' ? 'desc' : 'asc' }))}>
                      {f.label}
                      {sort.field === f.name && (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </button>
                  )}
                </th>
              ))}
              <th className="w-24 px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {list.isLoading ? (
              <tr>
                <td colSpan={columns.length + 2}>
                  <Spinner />
                </td>
              </tr>
            ) : list.isError ? (
              <tr>
                <td colSpan={columns.length + 2} className="p-4">
                  <ErrorBox error={list.error} />
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 2}>
                  <Empty title={debouncedQ || activeFilters ? 'Nessun risultato con questi filtri' : `Nessun elemento in ${def.labelPlural.toLowerCase()}`} />
                </td>
              </tr>
            ) : (
              items.map((r) => (
                <tr key={r.id} className="group cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => openRow(r)}>
                  {approvableIds.length > 0 && (
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      {r._approvable && <input type="checkbox" checked={selected.has(r.id)} onChange={(e) => setSelected((s) => { const n = new Set(s); e.target.checked ? n.add(r.id) : n.delete(r.id); return n; })} />}
                    </td>
                  )}
                  {columns.map((f, i) => (
                    <td key={f.name} className={cx('max-w-[280px] px-3 py-2', isNumeric(f) && 'text-right', i === 0 && 'font-medium text-navy')}>
                      {renderCell(f, r)}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-1 opacity-60 group-hover:opacity-100">
                      {r._locked && <Lock className="mt-1.5 h-3.5 w-3.5 text-slate-400" aria-label="Bloccato" />}
                      {r._approvable && (
                        <button title="Approva" className="rounded p-1 text-emerald-600 hover:bg-emerald-50" onClick={() => approve.mutate({ ids: [r.id] })}>
                          <Check className="h-4 w-4" />
                        </button>
                      )}
                      {perm('delete') && !r._locked && (
                        <button title="Elimina" className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setToDelete(r)}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between px-4 py-2.5 text-xs text-slate-500">
        <span>
          {total.toLocaleString('it-IT')} {total === 1 ? 'elemento' : 'elementi'}
        </span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} icon={<ChevronLeft className="h-4 w-4" />} aria-label="Pagina precedente" />
          <span>
            Pagina {page} di {pages}
          </span>
          <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} icon={<ChevronRight className="h-4 w-4" />} aria-label="Pagina successiva" />
        </div>
      </div>
    </>
  );

  return (
    <>
      {embedded ? (
        <Card title={title ?? def.labelPlural} subtitle={subtitle} actions={toolbar} padded={false}>
          {table}
        </Card>
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-navy">{title ?? def.labelPlural}</h1>
              {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
            </div>
            {toolbar}
          </div>
          <Card padded={false}>{table}</Card>
        </>
      )}
      <RecordModal def={def} record={editing} fixed={fixed} open={!!editing} onClose={() => setEditing(null)} />
      <RecordModal def={def} record={null} fixed={fixed} open={creating} onClose={() => setCreating(false)} />
      <Confirm open={!!toDelete} title={`Eliminare ${def.label.toLowerCase()}?`} message={<>L'elemento verrà rimosso dagli elenchi e la cancellazione resterà tracciata nell'audit log. Se ci sono elementi collegati, l'eliminazione verrà bloccata.</>} danger confirmLabel="Elimina" loading={del.isPending} onConfirm={() => del.mutate(toDelete.id)} onClose={() => setToDelete(null)} />
    </>
  );
}

export function ExportButtons({ onExport }: { onExport: (f: 'xlsx' | 'pdf') => void }) {
  return (
    <div className="flex">
      <Button className="rounded-r-none" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => onExport('xlsx')}>
        Excel
      </Button>
      <Button className="-ml-px rounded-l-none" icon={<Download className="h-4 w-4" />} onClick={() => onExport('pdf')}>
        PDF
      </Button>
    </div>
  );
}

export function useResourceDef(key: ResourceKey) {
  return useMemo(() => RESOURCES[key], [key]);
}
