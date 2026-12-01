import { z, ZodTypeAny } from 'zod';
import type { FieldDef, ResourceDef } from './resources';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function emptyToNull(v: unknown) {
  return v === '' || v === undefined ? null : v;
}

export function fieldSchema(f: FieldDef): ZodTypeAny {
  let s: ZodTypeAny;
  switch (f.type) {
    case 'text':
    case 'textarea':
      s = z.string().trim().max(f.maxLength ?? (f.type === 'textarea' ? 5000 : 255), `Massimo ${f.maxLength ?? 255} caratteri`);
      if (f.required) s = (s as z.ZodString).min(1, 'Campo obbligatorio');
      break;
    case 'email':
      s = z.string().trim().email('Email non valida');
      break;
    case 'number':
    case 'money':
    case 'percent':
    case 'integer': {
      let n = z.coerce.number({ invalid_type_error: 'Numero non valido' }).refine(Number.isFinite, 'Numero non valido');
      let base: z.ZodNumber = z.coerce.number({ invalid_type_error: 'Numero non valido' });
      if (f.type === 'integer') base = base.int('Deve essere un numero intero');
      if (f.min != null) base = base.min(f.min, `Valore minimo ${f.min}`);
      if (f.max != null) base = base.max(f.max, `Valore massimo ${f.max}`);
      if (f.type === 'money') base = base.min(-1e15).max(1e15);
      n = base.refine(Number.isFinite, 'Numero non valido');
      s = n;
      break;
    }
    case 'date':
      s = z.string().regex(DATE_RE, 'Data non valida (AAAA-MM-GG)');
      break;
    case 'boolean':
      s = z.coerce.boolean();
      break;
    case 'select':
      s = z.enum((f.options ?? []).map((o) => o.value) as [string, ...string[]], {
        errorMap: () => ({ message: 'Valore non ammesso' }),
      });
      break;
    case 'ref':
      s = z.string().regex(UUID_RE, 'Riferimento non valido');
      break;
    default:
      s = z.any();
  }
  if (!f.required) s = z.preprocess(emptyToNull, s.nullable().optional());
  else s = z.preprocess((v) => (v === '' ? undefined : v), s);
  return s;
}

/** Schema di validazione per creazione/modifica. In modifica tutti i campi sono opzionali. */
export function resourceSchema(def: ResourceDef, mode: 'create' | 'update') {
  const shape: Record<string, ZodTypeAny> = {};
  for (const f of def.fields) {
    if (f.readOnly) continue;
    let s = fieldSchema(f);
    if (mode === 'update' || (f.name === def.autoCode?.field)) s = s.optional();
    shape[f.name] = s;
  }
  return z.object(shape).strict();
}

export function formatZodError(err: z.ZodError, def?: ResourceDef): { field: string; message: string }[] {
  return err.issues.map((i) => {
    const field = String(i.path[0] ?? '');
    const label = def?.fields.find((f) => f.name === field)?.label ?? field;
    const msg = i.code === 'unrecognized_keys' ? `Campi non ammessi: ${(i as any).keys.join(', ')}` : i.message === 'Required' ? 'Campo obbligatorio' : i.message;
    return { field, message: label ? `${label}: ${msg}` : msg };
  });
}
