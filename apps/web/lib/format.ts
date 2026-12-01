export { fmtEur, fmtNum, fmtPct, fmtDate, fmtDateTime } from '@veltris/shared';

export const daysLabel = (d: number) => (d < 0 ? `scaduta da ${-d} g` : d === 0 ? 'oggi' : d === 1 ? 'domani' : `tra ${d} g`);

export const todayIso = () => new Date().toISOString().slice(0, 10);
export const yearStartIso = () => `${new Date().getFullYear()}-01-01`;
