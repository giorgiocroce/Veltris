'use client';
import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface Me {
  user: { id: string; email: string; firstName: string; lastName: string; isSuperAdmin: boolean; mfaEnabled: boolean };
  mfaRequired: boolean;
  mustChangePassword: boolean;
  tenant?: string;
  companies: { id: string; name: string; role: string }[];
  company: { id: string; name: string } | null;
  role?: { key: string; name: string };
  dataScope?: 'all' | 'assigned';
  employeeId?: string | null;
  permissions: string[];
  modules: string[];
}

export function useMeQuery() {
  return useQuery<Me>({ queryKey: ['me'], queryFn: () => api.get('/auth/me'), staleTime: 60_000, retry: false });
}

export const SessionContext = createContext<Me | null>(null);

export function useSession(): Me {
  const s = useContext(SessionContext);
  if (!s) throw new Error('Sessione non disponibile');
  return s;
}

export function useCan() {
  const me = useSession();
  const set = new Set(me.permissions);
  return (code: string) => set.has(code);
}
