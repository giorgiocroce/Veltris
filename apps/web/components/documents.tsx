'use client';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileUp, History, Trash2, Upload } from 'lucide-react';
import { fmtDate, fmtDateTime } from '@veltris/shared';
import { api, qs } from '@/lib/api';
import { useCan } from '@/lib/session';
import { Badge, Button, Confirm, Empty, ErrorBox, Field, Input, Modal, Select, Spinner } from './ui';
import { useToast } from './toast';

export const DOC_CATEGORIES: Record<string, string> = {
  generale: 'Generale',
  tecnico: 'Tecnico',
  contratto: 'Contratto',
  sicurezza: 'Sicurezza',
  amministrativo: 'Amministrativo',
  personale: 'Personale',
  fiscale: 'Fiscale',
  altro: 'Altro',
};
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.jpg,.jpeg,.png,.dwg,.zip,.p7m';
const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function UploadModal({ open, onClose, entityType, entityId }: { open: boolean; onClose: () => void; entityType?: string; entityId?: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('generale');
  const [expiresAt, setExpiresAt] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append('file', file!);
      if (name) fd.append('name', name);
      fd.append('category', category);
      if (expiresAt) fd.append('expiresAt', expiresAt);
      if (entityType && entityId) {
        fd.append('entityType', entityType);
        fd.append('entityId', entityId);
      }
      return api.upload('/documents', fd);
    },
    onSuccess: () => {
      toast.ok('Documento caricato');
      qc.invalidateQueries({ queryKey: ['documents'] });
      setFile(null);
      setName('');
      setExpiresAt('');
      onClose();
    },
  });
  return (
    <Modal open={open} onClose={onClose} title="Carica documento">
      <form onSubmit={(e) => { e.preventDefault(); if (file) m.mutate(); }} className="space-y-3">
        <Field label="File" required help="PDF, Office, immagini, DWG, ZIP, P7M. Massimo 25 MB.">
          <input type="file" accept={ACCEPT} onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !name) setName(f.name); }} className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-electric-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-electric" />
        </Field>
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoria">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(DOC_CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </Field>
          <Field label="Scadenza" help="Genera una scadenza da monitorare">
            <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </Field>
        </div>
        {m.error ? <ErrorBox error={m.error} /> : null}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" onClick={onClose}>Annulla</Button>
          <Button type="submit" variant="primary" disabled={!file} loading={m.isPending} icon={<Upload className="h-4 w-4" />}>Carica</Button>
        </div>
      </form>
    </Modal>
  );
}

export function DocumentList({ entityType, entityId, q, category, highlight }: { entityType?: string; entityId?: string; q?: string; category?: string; highlight?: string }) {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['documents', entityType, entityId, q, category], queryFn: () => api.get<any[]>(`/documents${qs({ entityType, entityId, q, category })}`) });
  const [versions, setVersions] = useState<any | null>(null);
  const [toDelete, setToDelete] = useState<any | null>(null);
  const verInput = useRef<HTMLInputElement>(null);
  const [verTarget, setVerTarget] = useState<string | null>(null);
  const newVersion = useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => {
      const fd = new FormData();
      fd.append('file', file);
      return api.upload(`/documents/${id}/versions`, fd);
    },
    onSuccess: () => { toast.ok('Nuova versione caricata'); qc.invalidateQueries({ queryKey: ['documents'] }); },
    onError: (e) => toast.error(e),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.del(`/documents/${id}`),
    onSuccess: () => { toast.ok('Documento eliminato'); setToDelete(null); qc.invalidateQueries({ queryKey: ['documents'] }); },
    onError: (e) => { toast.error(e); setToDelete(null); },
  });
  if (list.isLoading) return <Spinner />;
  if (list.isError) return <ErrorBox error={list.error} />;
  if (!list.data?.length) return <Empty title="Nessun documento" />;
  return (
    <>
      <input ref={verInput} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f && verTarget) newVersion.mutate({ id: verTarget, file: f }); e.target.value = ''; }} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2">Nome</th>
              <th className="px-3 py-2">Categoria</th>
              {!entityId && <th className="px-3 py-2">Collegato a</th>}
              <th className="px-3 py-2">Versione</th>
              <th className="px-3 py-2">Scadenza</th>
              <th className="px-3 py-2">Caricato</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {list.data.map((d) => (
              <tr key={d.id} className={`border-b border-slate-100 ${highlight === d.id ? 'bg-electric-50' : ''}`}>
                <td className="px-3 py-2 font-medium text-navy">
                  {d.name}
                  <div className="text-xs font-normal text-slate-400">{size(d.size)}</div>
                </td>
                <td className="px-3 py-2"><Badge>{DOC_CATEGORIES[d.category] ?? d.category}</Badge></td>
                {!entityId && (
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {d.links.length ? d.links.map((l: any) => <div key={l.id}>{l.label}: {l.title}</div>) : '—'}
                  </td>
                )}
                <td className="px-3 py-2 tabular">v{d.versionNo}</td>
                <td className="px-3 py-2 tabular">{d.expiresAt ? fmtDate(d.expiresAt) : '—'}</td>
                <td className="px-3 py-2 text-xs text-slate-500">{fmtDateTime(d.createdAt)}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <button title="Scarica" className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => api.download(`/documents/${d.id}/download`).catch(toast.error)}>
                      <Download className="h-4 w-4" />
                    </button>
                    <button title="Versioni" className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => setVersions(d)}>
                      <History className="h-4 w-4" />
                    </button>
                    {can('core.document.update') && (
                      <button title="Carica nuova versione" className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => { setVerTarget(d.id); verInput.current?.click(); }}>
                        <FileUp className="h-4 w-4" />
                      </button>
                    )}
                    {can('core.document.delete') && (
                      <button title="Elimina" className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setToDelete(d)}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!versions} onClose={() => setVersions(null)} title={`Versioni: ${versions?.name ?? ''}`}>
        <ul className="divide-y divide-slate-100 text-sm">
          {versions?.versions.map((v: any) => (
            <li key={v.versionNo} className="flex items-center justify-between py-2">
              <span>
                <b>v{v.versionNo}</b> · {fmtDateTime(v.createdAt)} · {size(v.size)}
              </span>
              <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => api.download(`/documents/${versions.id}/download?v=${v.versionNo}`).catch(toast.error)}>
                Scarica
              </Button>
            </li>
          ))}
        </ul>
      </Modal>
      <Confirm open={!!toDelete} danger title="Eliminare il documento?" message={`"${toDelete?.name}" e tutte le sue versioni non saranno più visibili. L'operazione resta tracciata nell'audit log.`} confirmLabel="Elimina" loading={del.isPending} onConfirm={() => del.mutate(toDelete.id)} onClose={() => setToDelete(null)} />
    </>
  );
}

/** Documenti collegati a un record (commessa, fornitore, dipendente…). */
export function DocumentsPanel({ entityType, entityId }: { entityType: string; entityId: string }) {
  const can = useCan();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      {can('core.document.create') && (
        <div className="flex justify-end">
          <Button variant="primary" icon={<Upload className="h-4 w-4" />} onClick={() => setOpen(true)}>
            Carica documento
          </Button>
        </div>
      )}
      <DocumentList entityType={entityType} entityId={entityId} />
      <UploadModal open={open} onClose={() => setOpen(false)} entityType={entityType} entityId={entityId} />
    </div>
  );
}

export { UploadModal };
