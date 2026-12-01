export const fmtEur = (v: number | string | null | undefined, digits = 2) =>
  v == null || v === '' ? '—' : new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(v));

export const fmtNum = (v: number | string | null | undefined, digits = 2) =>
  v == null || v === '' ? '—' : new Intl.NumberFormat('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: digits }).format(Number(v));

export const fmtPct = (v: number | null | undefined) => (v == null ? 'n.d.' : `${fmtNum(v, 1)}%`);

export const fmtDate = (v: string | Date | null | undefined) => {
  if (!v) return '—';
  const s = typeof v === 'string' ? v : v.toISOString();
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export const fmtDateTime = (v: string | Date | null | undefined) =>
  v ? new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(v)) : '—';

/** Converte una data in stringa ISO AAAA-MM-GG usando il calendario UTC (le date di competenza non hanno orario). */
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
