'use client';

export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: any) {
    super(message);
  }
}

const COMPANY_KEY = 'veltris.company';

export function getCompanyId(): string | null {
  try {
    return localStorage.getItem(COMPANY_KEY);
  } catch {
    return null;
  }
}
export function setCompanyId(id: string) {
  try {
    localStorage.setItem(COMPANY_KEY, id);
  } catch {
    /* archiviazione non disponibile: si usa l'azienda predefinita */
  }
}

function headers(extra?: Record<string, string>): Record<string, string> {
  const h: Record<string, string> = { 'x-veltris-csrf': '1', ...extra };
  const c = getCompanyId();
  if (c) h['x-company-id'] = c;
  return h;
}

async function handle(res: Response) {
  if (res.status === 401 && typeof window !== 'undefined') {
    const body = await res.json().catch(() => ({}));
    if (!location.pathname.startsWith('/login')) {
      if (body?.details?.mfaRequired) location.href = '/login?step=mfa';
      else location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
    }
    throw new ApiError(body.message || 'Sessione scaduta', 401, body.details);
  }
  if (res.status === 403) {
    const body = await res.json().catch(() => ({}));
    if (body?.details?.mustChangePassword && !location.pathname.startsWith('/login')) location.href = '/login?step=password';
    if (body?.details?.platformOnly && !location.pathname.startsWith('/platform')) location.href = '/platform';
    throw new ApiError(body.message || 'Accesso negato', 403, body.details);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.message || `Errore ${res.status}`, res.status, body.details);
  }
  if (res.status === 204) return null;
  const type = res.headers.get('content-type') || '';
  return type.includes('application/json') ? res.json() : res.text();
}

export function qs(params: Record<string, unknown>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const api = {
  get: <T = any>(path: string) => fetch(`/api${path}`, { headers: headers(), credentials: 'same-origin', cache: 'no-store' }).then(handle) as Promise<T>,
  post: <T = any>(path: string, body?: unknown) =>
    fetch(`/api${path}`, { method: 'POST', headers: headers({ 'content-type': 'application/json' }), body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' }).then(handle) as Promise<T>,
  put: <T = any>(path: string, body?: unknown) =>
    fetch(`/api${path}`, { method: 'PUT', headers: headers({ 'content-type': 'application/json' }), body: JSON.stringify(body ?? {}), credentials: 'same-origin' }).then(handle) as Promise<T>,
  patch: <T = any>(path: string, body?: unknown) =>
    fetch(`/api${path}`, { method: 'PATCH', headers: headers({ 'content-type': 'application/json' }), body: JSON.stringify(body ?? {}), credentials: 'same-origin' }).then(handle) as Promise<T>,
  del: <T = any>(path: string) => fetch(`/api${path}`, { method: 'DELETE', headers: headers(), credentials: 'same-origin' }).then(handle) as Promise<T>,
  upload: <T = any>(path: string, form: FormData) => fetch(`/api${path}`, { method: 'POST', headers: headers(), body: form, credentials: 'same-origin' }).then(handle) as Promise<T>,
  /** Scarica un file generato dall'API (export Excel/PDF/CSV, documenti) mantenendo intestazioni e sessione. */
  async download(path: string) {
    const res = await fetch(`/api${path}`, { headers: headers(), credentials: 'same-origin' });
    if (!res.ok) await handle(res);
    const blob = await res.blob();
    const cd = res.headers.get('content-disposition') || '';
    const m = cd.match(/filename\*=UTF-8''([^;]+)/) || cd.match(/filename="?([^";]+)"?/);
    const name = m ? decodeURIComponent(m[1]) : 'download';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
