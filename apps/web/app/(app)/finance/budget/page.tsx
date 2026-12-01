'use client';
import { ResourcePage } from '@/components/resource';

export default function BudgetPage() {
  return <ResourcePage resource="budgets" subtitle="Versione 0 = budget iniziale; le revisioni approvate sostituiscono la precedente come budget corrente" />;
}
