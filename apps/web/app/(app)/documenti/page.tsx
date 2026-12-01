'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, Upload } from 'lucide-react';
import { useCan } from '@/lib/session';
import { Button, Card, Input, PageHeader, Select } from '@/components/ui';
import { DOC_CATEGORIES, DocumentList, UploadModal } from '@/components/documents';

function Inner() {
  const can = useCan();
  const params = useSearchParams();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader
        title="Archivio documenti"
        subtitle="Tutti i documenti dell'azienda, con versioni, scadenze e collegamenti a commesse, fornitori e dipendenti. I file sono cifrati a riposo."
        actions={can('core.document.create') && <Button variant="primary" icon={<Upload className="h-4 w-4" />} onClick={() => setOpen(true)}>Carica documento</Button>}
      />
      <Card padded={false}>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per nome…" className="w-64 pl-8" />
          </div>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-48">
            <option value="">Tutte le categorie</option>
            {Object.entries(DOC_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
        <DocumentList q={q || undefined} category={category || undefined} highlight={params.get('id') ?? undefined} />
      </Card>
      <UploadModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
