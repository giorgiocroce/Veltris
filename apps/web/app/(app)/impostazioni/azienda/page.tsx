'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Pencil, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { useCan, useSession } from '@/lib/session';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, PageHeader, Spinner } from '@/components/ui';
import { useToast } from '@/components/toast';

const FIELDS: [string, string, boolean?][] = [
  ['name', 'Ragione sociale', true],
  ['vatNumber', 'Partita IVA'],
  ['taxCode', 'Codice fiscale'],
  ['address', 'Indirizzo'],
  ['city', 'Città'],
  ['province', 'Provincia'],
  ['zip', 'CAP'],
  ['email', 'Email'],
  ['phone', 'Telefono'],
];

function CompanyForm({ company, onClose }: { company: any | null; onClose: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map(([k]) => [k, company?.[k] ?? ''])));
  const qc = useQueryClient();
  const toast = useToast();
  const save = useMutation({
    mutationFn: () => (company ? api.patch(`/admin/companies/${company.id}`, { ...v, version: company.version }) : api.post('/admin/companies', v)),
    onSuccess: () => {
      toast.ok(company ? 'Dati aziendali salvati' : 'Azienda creata: sei stato aggiunto come amministratore');
      qc.invalidateQueries({ queryKey: ['companies'] });
      qc.invalidateQueries({ queryKey: ['me'] });
      onClose();
    },
  });
  return (
    <Modal open onClose={onClose} title={company ? `Modifica ${company.name}` : 'Nuova azienda'} footer={<><Button onClick={onClose}>Annulla</Button><Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Salva</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {FIELDS.map(([k, l, r]) => (
          <Field key={k} label={l} required={r}>
            <Input value={v[k]} onChange={(e) => setV((s) => ({ ...s, [k]: e.target.value }))} />
          </Field>
        ))}
      </div>
      {save.error ? <div className="mt-3"><ErrorBox error={save.error} /></div> : null}
    </Modal>
  );
}

export default function CompaniesPage() {
  const can = useCan();
  const me = useSession();
  const [edit, setEdit] = useState<any | null | undefined>(undefined);
  const q = useQuery({ queryKey: ['companies'], queryFn: () => api.get<any[]>('/admin/companies') });
  return (
    <>
      <PageHeader
        title="Aziende del gruppo"
        subtitle="Ogni azienda ha dati, commesse e personale separati; gli utenti possono accedere a più aziende con ruoli diversi"
        actions={can('core.company.create') && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit(null)}>Nuova azienda</Button>}
      />
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorBox error={q.error} />
      ) : !q.data?.length ? (
        <Empty />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {q.data.map((c) => (
            <Card key={c.id} title={<span className="flex items-center gap-2"><Building2 className="h-4 w-4 text-electric" />{c.name}</span>} actions={<>{c.id === me.company?.id && <Badge tone="blue">in uso</Badge>}{can('core.company.update') && <Button size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEdit(c)}>Modifica</Button>}</>}>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {FIELDS.slice(1).map(([k, l]) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-500">{l}</dt>
                    <dd className="text-slate-800">{c[k] || '—'}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ))}
        </div>
      )}
      {edit !== undefined && <CompanyForm company={edit} onClose={() => setEdit(undefined)} />}
    </>
  );
}
