'use client';
import { use } from 'react';
import { notFound } from 'next/navigation';
import { SIMPLE_PAGES } from '@/lib/nav';
import { ResourcePage } from '@/components/resource';
import { useCan } from '@/lib/session';
import { RESOURCES } from '@veltris/shared';
import { Card, Empty } from '@/components/ui';

/** Pagine elenco standard: la definizione della risorsa genera tabella, filtri, form ed esportazioni. */
export default function SimpleResourcePage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = use(params);
  const page = SIMPLE_PAGES[slug.join('/')];
  const can = useCan();
  if (!page) notFound();
  const def = RESOURCES[page.resource];
  if (!can(`${def.module}.${def.perm}.view`))
    return (
      <Card>
        <Empty title="Non hai i permessi per vedere questa sezione" />
      </Card>
    );
  return <ResourcePage key={page.resource} resource={page.resource} title={page.title} subtitle={page.subtitle} />;
}
