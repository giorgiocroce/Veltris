import { Prisma } from '@veltris/db';

/** Decimal → number, Date → stringa ISO. Applicato a ogni risposta JSON. */
export function serialize(v: unknown): unknown {
  if (v == null) return v;
  if (v instanceof Prisma.Decimal) return v.toNumber();
  if (v instanceof Date) return v.toISOString();
  if (Buffer.isBuffer(v)) return undefined;
  if (Array.isArray(v)) return v.map(serialize);
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (k === 'passwordHash' || k === 'mfaSecret' || k === 'tokenHash') continue;
      out[k] = serialize(val);
    }
    return out;
  }
  if (typeof v === 'bigint') return Number(v);
  return v;
}

export const toDate = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
export const toDecimal = (n: number | string) => new Prisma.Decimal(String(n));
