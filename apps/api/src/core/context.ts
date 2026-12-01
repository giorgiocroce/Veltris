import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma } from '@veltris/db';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  tenantId: string | null;
  isSuperAdmin: boolean;
  mfaEnabled: boolean;
  mustChangePassword: boolean;
}

export interface RequestContext {
  user: AuthUser;
  sessionId: string;
  tenantId: string;
  companyId: string;
  roleKey: string;
  roleName: string;
  perms: Set<string>;
  dataScope: 'all' | 'assigned';
  employeeId: string | null;
  ip: string | null;
  tx?: Prisma.TransactionClient;
  assignedProjectIds?: string[];
}

export const als = new AsyncLocalStorage<RequestContext>();

export function ctx(): RequestContext {
  const c = als.getStore();
  if (!c) throw new Error('Contesto della richiesta non disponibile');
  return c;
}

/** Client Prisma della richiesta corrente: transazione con app.tenant_id impostato (RLS attiva). */
export function db(): Prisma.TransactionClient {
  const c = ctx();
  if (!c.tx) throw new Error('Transazione non disponibile');
  return c.tx;
}
