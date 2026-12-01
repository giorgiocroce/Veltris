import { test } from 'node:test';
import assert from 'node:assert/strict';
import { margin, marginPct, costIncidencePct, variance, productionToInvoice, sumAmounts, economicKpis, forecastAtCompletion } from './kpi';

test('margine = ricavi - costi', () => {
  assert.equal(margin(1000, 750.25), 249.75);
  assert.equal(margin(0, 100), -100);
});

test('marginalità % con arrotondamento al centesimo', () => {
  assert.equal(marginPct(1000, 750), 25);
  assert.equal(marginPct(3, 2), 33.33);
  assert.equal(marginPct(100, 150), -50);
});

test('ricavi zero: marginalità e incidenza non calcolabili (n.d.), mai infinito', () => {
  assert.equal(marginPct(0, 500), null);
  assert.equal(costIncidencePct(0, 500), null);
});

test('incidenza costi %', () => {
  assert.equal(costIncidencePct(1000, 750), 75);
  assert.equal(costIncidencePct(200, 0), 0);
});

test('somme senza errori di virgola mobile', () => {
  assert.equal(sumAmounts([0.1, 0.2]), 0.3);
  assert.equal(sumAmounts(['1234.56', 0.44, null, undefined, '']), 1235);
});

test('scostamento budget/consuntivo', () => {
  assert.deepEqual(variance(1100, 1000), { value: 100, pct: 10 });
  assert.deepEqual(variance(900, 1000), { value: -100, pct: -10 });
  assert.deepEqual(variance(50, 0), { value: 50, pct: null });
});

test('produzione da fatturare', () => {
  assert.equal(productionToInvoice(500000, 420000.5), 79999.5);
});

test('kpi economici aggregati', () => {
  assert.deepEqual(economicKpis(200, 150), { revenues: 200, costs: 150, margin: 50, marginPct: 25, costIncidencePct: 75 });
});

test('previsione a finire', () => {
  // budget costi 800, avanzamento 40%, già spesi 400 (budget maturato 320): a finire 480, totale 880
  assert.deepEqual(forecastAtCompletion({ actualCosts: 400, budgetCosts: 800, budgetRevenues: 1000, contractAmount: 950, progressPct: 40 }), {
    revenueAtCompletion: 1000, costToComplete: 480, costAtCompletion: 880, marginAtCompletion: 120, marginAtCompletionPct: 12, method: 'budget_residuo',
  });
  // senza budget: proiezione dei costi sull'avanzamento, ricavo dal contratto
  assert.deepEqual(forecastAtCompletion({ actualCosts: 300, budgetCosts: 0, budgetRevenues: 0, contractAmount: 1000, progressPct: 25 }), {
    revenueAtCompletion: 1000, costToComplete: 900, costAtCompletion: 1200, marginAtCompletion: -200, marginAtCompletionPct: -20, method: 'proiezione_avanzamento',
  });
  assert.equal(forecastAtCompletion({ actualCosts: 300, budgetCosts: 0, budgetRevenues: 0, contractAmount: 1000, progressPct: 0 }), null);
  assert.equal(forecastAtCompletion({ actualCosts: 300, budgetCosts: 500, budgetRevenues: 0, contractAmount: 0, progressPct: 10 }), null);
});
