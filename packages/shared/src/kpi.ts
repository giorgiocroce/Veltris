/**
 * Catalogo KPI: ogni formula è definita UNA sola volta e usata da dashboard, report, export e (in futuro) assistente AI.
 * Gli importi arrivano come numeri in euro con 2 decimali; i calcoli lavorano in centesimi interi per evitare errori di arrotondamento.
 */

export const toCents = (v: number | string | null | undefined): number => {
  if (v == null || v === '') return 0;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
};
export const fromCents = (c: number): number => c / 100;

/** Somma importi senza errori di virgola mobile. */
export function sumAmounts(values: Array<number | string | null | undefined>): number {
  return fromCents(values.reduce<number>((acc, v) => acc + toCents(v), 0));
}

/** Margine = Ricavi - Costi */
export function margin(revenues: number, costs: number): number {
  return fromCents(toCents(revenues) - toCents(costs));
}

/** Marginalità % = (Margine / Ricavi) × 100. null se i ricavi sono zero (mostrata come "n.d."). */
export function marginPct(revenues: number, costs: number): number | null {
  const r = toCents(revenues);
  if (r === 0) return null;
  return round2(((r - toCents(costs)) / r) * 100);
}

/** Incidenza costi % = (Costi / Ricavi) × 100. null se i ricavi sono zero. */
export function costIncidencePct(revenues: number, costs: number): number | null {
  const r = toCents(revenues);
  if (r === 0) return null;
  return round2((toCents(costs) / r) * 100);
}

/** Scostamento = Consuntivo - Budget, in valore e in % sul budget (null se budget zero). */
export function variance(actual: number, budget: number): { value: number; pct: number | null } {
  const b = toCents(budget);
  const diff = toCents(actual) - b;
  return { value: fromCents(diff), pct: b === 0 ? null : round2((diff / Math.abs(b)) * 100) };
}

/** Produzione da fatturare = Produzione realizzata (SAL maturati) - Ricavi fatturati. */
export function productionToInvoice(production: number, invoiced: number): number {
  return fromCents(toCents(production) - toCents(invoiced));
}

export interface Forecast {
  /** Ricavo a vita intera: budget ricavi in vigore, altrimenti importo contrattuale */
  revenueAtCompletion: number;
  /** Costo ancora da sostenere per finire la commessa */
  costToComplete: number;
  /** Costo previsto a finire = costi sostenuti + costo a finire */
  costAtCompletion: number;
  marginAtCompletion: number;
  marginAtCompletionPct: number | null;
  method: 'budget_residuo' | 'proiezione_avanzamento';
}

/**
 * Previsione a finire della commessa.
 * - Con un budget dei costi: costo a finire = budget dei costi non ancora maturato (budget × (1 − avanzamento)),
 *   cioè il lavoro residuo valorizzato a budget; gli extracosti già sostenuti restano nel consuntivo.
 * - Senza budget ma con avanzamento > 0: proiezione lineare dei costi sostenuti sull'avanzamento.
 * Restituisce null se non ci sono elementi per stimare (né budget né avanzamento, oppure nessun ricavo atteso).
 */
export function forecastAtCompletion(i: { actualCosts: number; budgetCosts: number; budgetRevenues: number; contractAmount: number; progressPct: number }): Forecast | null {
  const revenue = i.budgetRevenues > 0 ? i.budgetRevenues : i.contractAmount;
  if (!(revenue > 0)) return null;
  const progress = Math.min(Math.max(i.progressPct, 0), 100);
  let costToComplete: number;
  let method: Forecast['method'];
  if (i.budgetCosts > 0) {
    costToComplete = fromCents(Math.max(0, Math.round((toCents(i.budgetCosts) * (100 - progress)) / 100)));
    method = 'budget_residuo';
  } else if (progress > 0) {
    const eac = Math.round((toCents(i.actualCosts) * 100) / progress);
    costToComplete = fromCents(Math.max(0, eac - toCents(i.actualCosts)));
    method = 'proiezione_avanzamento';
  } else return null;
  const costAtCompletion = fromCents(toCents(i.actualCosts) + toCents(costToComplete));
  return {
    revenueAtCompletion: fromCents(toCents(revenue)),
    costToComplete,
    costAtCompletion,
    marginAtCompletion: margin(revenue, costAtCompletion),
    marginAtCompletionPct: marginPct(revenue, costAtCompletion),
    method,
  };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface EconomicKpis {
  revenues: number;
  costs: number;
  margin: number;
  marginPct: number | null;
  costIncidencePct: number | null;
}

export function economicKpis(revenues: number, costs: number): EconomicKpis {
  return {
    revenues: fromCents(toCents(revenues)),
    costs: fromCents(toCents(costs)),
    margin: margin(revenues, costs),
    marginPct: marginPct(revenues, costs),
    costIncidencePct: costIncidencePct(revenues, costs),
  };
}

export const KPI_DEFINITIONS = [
  { key: 'costAtCompletion', label: 'Costo previsto a finire', formula: 'Costi sostenuti + budget costi × (1 − avanzamento); senza budget: costi sostenuti ÷ avanzamento' },
  { key: 'marginAtCompletion', label: 'Margine previsto a finire', formula: 'Ricavo a vita intera (budget ricavi o importo contrattuale) − Costo previsto a finire' },
  { key: 'revenues', label: 'Ricavi totali', formula: 'Σ ricavi di competenza nel periodo' },
  { key: 'costs', label: 'Costi totali', formula: 'Σ costi di competenza nel periodo' },
  { key: 'margin', label: 'Margine lordo', formula: 'Ricavi − Costi' },
  { key: 'marginPct', label: 'Marginalità %', formula: '(Margine ÷ Ricavi) × 100' },
  { key: 'costIncidencePct', label: 'Incidenza costi %', formula: '(Costi ÷ Ricavi) × 100' },
  { key: 'variance', label: 'Scostamento budget/consuntivo', formula: 'Consuntivo − Budget' },
  { key: 'production', label: 'Produzione realizzata', formula: 'Σ importi SAL approvati alla data' },
  { key: 'toInvoice', label: 'Produzione da fatturare', formula: 'Produzione realizzata − Ricavi fatturati' },
] as const;
