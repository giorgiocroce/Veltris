'use client';
import { X } from 'lucide-react';
import { Button, Field, Input } from './ui';
import { RefSelect } from './resource';

export type EconFilters = { from?: string; to?: string; projectId?: string; customerId?: string; supplierId?: string; categoryId?: string; costCenterId?: string };

/** Barra filtri comune alle analisi economiche: periodo, commessa, cliente, fornitore, categoria, centro di costo. */
export function EconFilterBar({ value, onChange, fields = ['period', 'projectId', 'customerId', 'supplierId', 'categoryId', 'costCenterId'] }: { value: EconFilters; onChange: (v: EconFilters) => void; fields?: string[] }) {
  const set = (k: keyof EconFilters, v: string | null) => onChange({ ...value, [k]: v || undefined });
  const y = new Date().getFullYear();
  const presets: [string, EconFilters][] = [
    ['Anno corrente', { from: `${y}-01-01`, to: undefined }],
    ['Anno precedente', { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` }],
    ['Ultimi 12 mesi', { from: new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10), to: undefined }],
    ['Tutto', { from: undefined, to: undefined }],
  ];
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      {fields.includes('period') && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Dal">
            <Input type="date" value={value.from ?? ''} onChange={(e) => set('from', e.target.value)} />
          </Field>
          <Field label="Al">
            <Input type="date" value={value.to ?? ''} onChange={(e) => set('to', e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-1 pb-0.5">
            {presets.map(([l, p]) => (
              <Button key={l} size="sm" variant={value.from === p.from && value.to === p.to ? 'primary' : 'ghost'} onClick={() => onChange({ ...value, ...p })}>
                {l}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {fields.includes('projectId') && (
          <Field label="Commessa">
            <RefSelect resource="projects" value={value.projectId} onChange={(v) => set('projectId', v)} placeholder="Tutte" />
          </Field>
        )}
        {fields.includes('customerId') && (
          <Field label="Cliente">
            <RefSelect resource="customers" value={value.customerId} onChange={(v) => set('customerId', v)} placeholder="Tutti" />
          </Field>
        )}
        {fields.includes('supplierId') && (
          <Field label="Fornitore">
            <RefSelect resource="suppliers" value={value.supplierId} onChange={(v) => set('supplierId', v)} placeholder="Tutti" />
          </Field>
        )}
        {fields.includes('categoryId') && (
          <Field label="Categoria di costo">
            <RefSelect resource="costCategories" value={value.categoryId} onChange={(v) => set('categoryId', v)} placeholder="Tutte" />
          </Field>
        )}
        {fields.includes('costCenterId') && (
          <Field label="Centro di costo">
            <RefSelect resource="costCenters" value={value.costCenterId} onChange={(v) => set('costCenterId', v)} placeholder="Tutti" />
          </Field>
        )}
      </div>
      {(value.projectId || value.customerId || value.supplierId || value.categoryId || value.costCenterId) && (
        <Button size="sm" variant="ghost" icon={<X className="h-3.5 w-3.5" />} onClick={() => onChange({ from: value.from, to: value.to })}>
          Azzera filtri
        </Button>
      )}
    </div>
  );
}
