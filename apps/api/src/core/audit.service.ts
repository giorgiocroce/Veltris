import { Injectable } from '@nestjs/common';
import { als } from './context';
import { PrismaService } from './prisma.service';
import { serialize } from './serialize';

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  /** Registra un'operazione nella stessa transazione della richiesta (se presente). */
  async log(action: string, entityType?: string | null, entityId?: string | null, before?: unknown, after?: unknown) {
    const c = als.getStore();
    const data = {
      tenantId: c?.tenantId ?? null,
      companyId: c?.companyId ?? null,
      userId: c?.user.id ?? null,
      userEmail: c?.user.email ?? null,
      ip: c?.ip ?? null,
      action,
      entityType: entityType ?? null,
      entityId: entityId ?? null,
      before: before === undefined ? undefined : (serialize(diffBase(before, after)) as object),
      after: after === undefined ? undefined : (serialize(diffBase(after, before)) as object),
    };
    if (c?.tx) await c.tx.auditLog.create({ data });
    else await this.prisma.system.auditLog.create({ data });
  }

  /** Per eventi fuori da una richiesta autenticata (login, logout). */
  async logSystem(data: { tenantId?: string | null; userId?: string | null; userEmail?: string | null; ip?: string | null; action: string; entityType?: string; entityId?: string; after?: object }) {
    await this.prisma.system.auditLog.create({ data: { ...data } });
  }
}

/** In modifica salva solo i campi cambiati, per rendere leggibile lo storico. */
function diffBase(a: unknown, b: unknown): unknown {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a;
  const out: Record<string, unknown> = {};
  const sa = serialize(a) as Record<string, unknown>;
  const sb = serialize(b) as Record<string, unknown>;
  for (const k of Object.keys(sa)) {
    if (['updatedAt', 'version', 'createdAt'].includes(k)) continue;
    if (typeof sa[k] === 'object' && sa[k] !== null) continue;
    if (JSON.stringify(sa[k]) !== JSON.stringify(sb[k])) out[k] = sa[k];
  }
  return out;
}
