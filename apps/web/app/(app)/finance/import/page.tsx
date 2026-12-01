'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileUp, RotateCcw, Upload } from 'lucide-react';
import { fmtDate, fmtDateTime, fmtEur } from '@veltris/shared';
import { api } from '@/lib/api';
import { useCan } from '@/lib/session';
import { Badge, Button, Card, Confirm, cx, Empty, ErrorBox, Field, PageHeader, Select, Spinner, statusTone } from '@/components/ui';
import { useToast } from '@/components/toast';

type Job = { id: string; target: string; fileName: string; headers: string[]; sample: any[][]; totalRows: number; suggestedMapping?: Record<string, string>; mapping?: Record<string, string>; fields: { key: string; label: string; required?: boolean; help?: string }[] };
const STEPS = ['Caricamento', 'Mappatura colonne', 'Verifica', 'Conferma'];
const STATUS: Record<string, string> = { uploaded: 'Caricato', validated: 'Verificato', imported: 'Importato', reverted: 'Annullato' };

export default function ImportPage() {
  const can = useCan();
  const qc = useQueryClient();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState(can('finance.cost.create') ? 'costs' : 'revenues');
  const [file, setFile] = useState<File | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [check, setCheck] = useState<any | null>(null);
  const [skipDup, setSkipDup] = useState(true);
  const [done, setDone] = useState<any | null>(null);
  const [revert, setRevert] = useState<any | null>(null);
  const history = useQuery({ queryKey: ['imports'], queryFn: () => api.get<any[]>('/finance/imports') });

  const upload = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append('file', file!);
      fd.append('target', target);
      return api.upload<Job>('/finance/imports', fd);
    },
    onSuccess: (j) => { setJob(j); setMapping(j.suggestedMapping ?? {}); setStep(1); },
  });
  const validate = useMutation({
    mutationFn: () => api.post(`/finance/imports/${job!.id}/validate`, { mapping }),
    onSuccess: (r) => { setCheck(r); setStep(2); },
  });
  const confirm = useMutation({
    mutationFn: () => api.post(`/finance/imports/${job!.id}/confirm`, { skipDuplicates: skipDup }),
    onSuccess: (r) => { setDone(r); setStep(3); qc.invalidateQueries(); },
  });
  const doRevert = useMutation({
    mutationFn: (id: string) => api.post(`/finance/imports/${id}/revert`),
    onSuccess: (r: any) => { toast.ok(`Importazione annullata: ${r.reverted} movimenti rimossi`); setRevert(null); qc.invalidateQueries(); },
    onError: (e) => { toast.error(e); setRevert(null); },
  });
  const reset = () => { setStep(0); setFile(null); setJob(null); setCheck(null); setDone(null); setMapping({}); };

  return (
    <>
      <PageHeader title="Importa da Excel o CSV" subtitle="Carica costi o ricavi da un file: nessun dato viene scritto prima della tua conferma, e un'importazione può essere annullata per intero" />
      <Card>
        <ol className="mb-5 flex flex-wrap gap-2">
          {STEPS.map((s, i) => (
            <li key={s} className={cx('flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium', i === step ? 'bg-electric text-white' : i < step ? 'bg-electric-50 text-electric' : 'bg-slate-100 text-slate-500')}>
              <span>{i + 1}</span> {s}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <form onSubmit={(e) => { e.preventDefault(); if (file) upload.mutate(); }} className="max-w-xl space-y-4">
            <Field label="Cosa vuoi importare">
              <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                {can('finance.cost.create') && <option value="costs">Costi</option>}
                {can('finance.revenue.create') && <option value="revenues">Ricavi</option>}
              </Select>
            </Field>
            <Field label="File" help="Excel (.xlsx) o CSV, con una riga di intestazione. Massimo 20.000 righe e 15 MB.">
              <input type="file" accept=".xlsx,.csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-electric-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-electric" />
            </Field>
            {upload.error ? <ErrorBox error={upload.error} /> : null}
            <Button type="submit" variant="primary" disabled={!file} loading={upload.isPending} icon={<Upload className="h-4 w-4" />}>Carica e prosegui</Button>
          </form>
        )}

        {step === 1 && job && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              <b>{job.fileName}</b>: {job.totalRows.toLocaleString('it-IT')} righe. Associa a ogni campo la colonna del file corrispondente; le associazioni proposte sono state riconosciute dalle intestazioni.
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {job.fields.map((f) => (
                <Field key={f.key} label={f.label} required={f.required} help={f.help}>
                  <Select value={mapping[f.key] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}>
                    <option value="">— non importare —</option>
                    {job.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </Select>
                </Field>
              ))}
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Prime righe del file</div>
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50">{job.headers.map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 text-left font-semibold text-slate-600">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {job.sample.map((r, i) => (
                      <tr key={i} className="border-t border-slate-100">{job.headers.map((h, j) => <td key={h} className="whitespace-nowrap px-2 py-1">{String((Array.isArray(r) ? r[j] : r[h]) ?? '')}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {validate.error ? <ErrorBox error={validate.error} /> : null}
            <div className="flex gap-2">
              <Button onClick={reset}>Ricomincia</Button>
              <Button variant="primary" loading={validate.isPending} onClick={() => validate.mutate()}>Verifica i dati</Button>
            </div>
          </div>
        )}

        {step === 2 && check && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {[
                ['Righe nel file', check.totalRows.toLocaleString('it-IT'), ''],
                ['Righe valide', check.validRows.toLocaleString('it-IT'), 'text-emerald-700'],
                ['Righe con errori', check.errorRows.toLocaleString('it-IT'), check.errorRows ? 'text-red-600' : ''],
                ['Possibili duplicati', check.duplicates.toLocaleString('it-IT'), check.duplicates ? 'text-amber-600' : ''],
                ['Totale importi validi', fmtEur(check.totalAmount), ''],
              ].map(([l, v, c]) => (
                <div key={l} className="rounded-md bg-slate-50 px-3 py-2">
                  <div className="text-[11px] text-slate-500">{l}</div>
                  <div className={cx('tabular text-lg font-semibold text-navy', c)}>{v}</div>
                </div>
              ))}
            </div>
            {check.errorRows > 0 && (
              <div>
                <div className="mb-1 text-sm font-medium text-red-700">Errori da correggere nel file (l'importazione è bloccata finché ci sono errori)</div>
                <div className="max-h-64 overflow-y-auto rounded-md border border-red-200">
                  <table className="w-full text-xs">
                    <tbody>
                      {check.errors.map((e: any) => (
                        <tr key={e.row} className="border-b border-red-100">
                          <td className="w-20 px-2 py-1 font-medium text-red-700">Riga {e.row}</td>
                          <td className="px-2 py-1 text-slate-700">{e.messages.join(' · ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {check.preview.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium text-slate-500">Anteprima dei movimenti che verranno creati</div>
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-left text-slate-600"><th className="px-2 py-1.5">Data</th><th className="px-2 py-1.5">Descrizione</th><th className="px-2 py-1.5">Documento</th><th className="px-2 py-1.5 text-right">Importo</th><th className="px-2 py-1.5" /></tr>
                    </thead>
                    <tbody>
                      {check.preview.map((r: any, i: number) => (
                        <tr key={i} className="border-t border-slate-100">
                          <td className="tabular px-2 py-1">{fmtDate(r.date)}</td>
                          <td className="px-2 py-1">{r.description}</td>
                          <td className="px-2 py-1">{r.documentNumber ?? ''}</td>
                          <td className="tabular px-2 py-1 text-right">{fmtEur(r.amount)}</td>
                          <td className="px-2 py-1">{r.duplicate && <Badge tone="amber">duplicato</Badge>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {check.duplicates > 0 && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} /> Salta le righe già presenti (stessa data, importo, descrizione, documento, commessa e controparte)
              </label>
            )}
            {confirm.error ? <ErrorBox error={confirm.error} /> : null}
            <div className="flex gap-2">
              <Button onClick={() => setStep(1)}>Torna alla mappatura</Button>
              <Button variant="primary" disabled={check.errorRows > 0 || check.validRows === 0} loading={confirm.isPending} onClick={() => confirm.mutate()}>
                Conferma e importa {skipDup ? check.validRows - check.duplicates : check.validRows} righe
              </Button>
            </div>
          </div>
        )}

        {step === 3 && done && (
          <div className="flex flex-col items-start gap-3">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
              <span className="font-medium">Importati {done.imported.toLocaleString('it-IT')} movimenti{done.skipped ? `, ${done.skipped} duplicati saltati` : ''}.</span>
            </div>
            <Button icon={<FileUp className="h-4 w-4" />} onClick={reset}>Nuova importazione</Button>
          </div>
        )}
      </Card>

      <Card title="Importazioni recenti" className="mt-4" padded={false}>
        {history.isLoading ? (
          <Spinner />
        ) : !history.data?.length ? (
          <Empty title="Nessuna importazione" />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2">Data</th><th className="px-3 py-2">File</th><th className="px-3 py-2">Tipo</th><th className="px-3 py-2 text-right">Righe</th><th className="px-3 py-2 text-right">Importate</th><th className="px-3 py-2">Stato</th><th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {history.data.map((j) => (
                <tr key={j.id} className="border-b border-slate-100">
                  <td className="px-4 py-2 text-xs text-slate-500">{fmtDateTime(j.createdAt)}</td>
                  <td className="px-3 py-2">{j.fileName}</td>
                  <td className="px-3 py-2">{j.target === 'costs' ? 'Costi' : 'Ricavi'}</td>
                  <td className="tabular px-3 py-2 text-right">{j.totalRows}</td>
                  <td className="tabular px-3 py-2 text-right">{j.importedRows ?? 0}</td>
                  <td className="px-3 py-2"><Badge tone={statusTone(j.status)}>{STATUS[j.status] ?? j.status}</Badge></td>
                  <td className="px-3 py-2 text-right">
                    {j.status === 'imported' && <Button size="sm" variant="danger" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setRevert(j)}>Annulla</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Confirm open={!!revert} danger title="Annullare l'importazione?" message={`Tutti i ${revert?.importedRows ?? ''} movimenti importati da "${revert?.fileName}" verranno eliminati. L'operazione resta registrata nell'audit log.`} confirmLabel="Annulla importazione" loading={doRevert.isPending} onConfirm={() => doRevert.mutate(revert.id)} onClose={() => setRevert(null)} />
    </>
  );
}
