'use client';
import { ResourcePage } from '@/components/resource';

export default function DipendentiPage() {
  return <ResourcePage resource="employees" subtitle="Apri un dipendente per la scheda completa: contratti, cantieri, formazione, idoneità, DPI, presenze" defaultFilters={{ status: 'attivo' }} />;
}
