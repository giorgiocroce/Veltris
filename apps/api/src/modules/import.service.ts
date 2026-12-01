import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import { Prisma } from '@veltris/db';
import { ctx, db } from '../core/context';
import { AuditService } from '../core/audit.service';
import { AppError, forbidden, invalid, notFound } from '../core/errors';

type Target = 'costs' | 'revenues';

interface TargetField {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
  help?: string;
}

const COMMON: TargetField[] = [
  { key: 'date', label: 'Data di competenza', required: true, aliases: ['data', 'data competenza', 'data documento', 'data registrazione', 'date', 'data fattura'] },
  { key: 'amount', label: 'Importo', required: true, aliases: ['importo', 'imponibile', 'totale', 'amount', 'valore', 'importo netto'], help: 'Accetta 1.234,56 oppure 1234.56; il simbolo € viene ignorato' },
  { key: 'description', label: 'Descrizione', required: true, aliases: ['descrizione', 'causale', 'oggetto', 'description', 'note'] },
  { key: 'documentNumber', label: 'Numero documento', aliases: ['numero', 'n. documento', 'numero documento', 'n documento', 'documento', 'fattura', 'protocollo'] },
  { key: 'projectCode', label: 'Codice commessa', aliases: ['commessa', 'codice commessa', 'cod. commessa', 'project'] },
  { key: 'subprojectCode', label: 'Codice sottocommessa', aliases: ['sottocommessa', 'codice sottocommessa', 'wbs'] },
];

const FIELDS: Record<Target, TargetField[]> = {
  costs: [
    ...COMMON,
    { key: 'categoryCode', label: 'Codice categoria di costo', aliases: ['categoria', 'codice categoria', 'categoria costo', 'voce di costo'] },
    { key: 'supplier', label: 'Fornitore (P.IVA, codice o ragione sociale)', aliases: ['fornitore', 'ragione sociale', 'partita iva fornitore', 'p.iva', 'piva', 'supplier'] },
    { key: 'costCenterCode', label: 'Codice centro di costo', aliases: ['centro di costo', 'cdc', 'centro costo'] },
    { key: 'dueDate', label: 'Scadenza pagamento', aliases: ['scadenza', 'data scadenza', 'scadenza pagamento'], help: 'Alimenta i flussi di cassa' },
    { key: 'settledAt', label: 'Data pagamento', aliases: ['data pagamento', 'pagato il', 'pagamento'] },
  ],
  revenues: [
    ...COMMON,
    { key: 'categoryCode', label: 'Codice categoria di ricavo', aliases: ['categoria', 'codice categoria', 'categoria ricavo'] },
    { key: 'customer', label: 'Cliente (P.IVA, codice o ragione sociale)', aliases: ['cliente', 'ragione sociale', 'partita iva cliente', 'p.iva', 'piva', 'customer'] },
    { key: 'kind', label: 'Tipo (fattura, sal, variante, altro)', aliases: ['tipo', 'tipologia'] },
    { key: 'invoiced', label: 'Fatturato (sì/no)', aliases: ['fatturato', 'emessa'] },
    { key: 'dueDate', label: 'Scadenza incasso', aliases: ['scadenza', 'data scadenza', 'scadenza incasso'], help: 'Alimenta i flussi di cassa' },
    { key: 'settledAt', label: 'Data incasso', aliases: ['data incasso', 'incassato il', 'incasso'] },
  ],
};

const MAX_ROWS = 20000;
const norm = (s: string) => s.toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Interpreta importi in formato italiano o internazionale. */
export function parseAmount(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  let s = String(v).replace(/[€\s]/g, '').replace(/EUR/i, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith('-')) {
    neg = true;
    s = s.slice(0, -1);
  }
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, '');
  else if (lastComma === -1 && (s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s) * (neg ? -1 : 1);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Interpreta date gg/mm/aaaa, gg-mm-aaaa, aaaa-mm-gg, gg.mm.aa e date di Excel. */
export function parseDate(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))) {
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += 2000;
  } else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  if (y < 1990 || y > 2100) return null;
  return dt.toISOString().slice(0, 10);
}

/**
 * Importazione guidata in quattro passi: caricamento → mappatura colonne → validazione con anteprima degli errori →
 * conferma. Nessun dato viene scritto prima della conferma; un import confermato può essere annullato per intero.
 */
@Injectable()
export class ImportService {
  constructor(private audit: AuditService) {}

  targets() {
    return FIELDS;
  }

  private assertTarget(target: string): Target {
    if (target !== 'costs' && target !== 'revenues') throw invalid('Tipo di importazione non valido');
    const perm = target === 'costs' ? 'finance.cost.create' : 'finance.revenue.create';
    if (!ctx().perms.has(perm)) throw forbidden();
    return target;
  }

  async upload(file: Express.Multer.File | undefined, targetRaw: string) {
    const target = this.assertTarget(targetRaw);
    if (!file) throw invalid('Nessun file caricato');
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    let headers: string[] = [];
    let rows: unknown[][] = [];
    if (/\.csv$/i.test(name) || /\.txt$/i.test(name)) {
      let text = file.buffer.toString('utf8');
      if (text.includes('�')) text = file.buffer.toString('latin1');
      text = text.replace(/^﻿/, '');
      const parsed = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy', delimitersToGuess: [';', ',', '\t', '|'] });
      if (parsed.errors.length && !parsed.data.length) throw invalid('Il file CSV non è leggibile');
      [headers, ...rows] = parsed.data as any;
    } else if (/\.xlsx$/i.test(name)) {
      const wb = new ExcelJS.Workbook();
      try {
        await wb.xlsx.load(file.buffer as any);
      } catch {
        throw invalid('Il file Excel non è leggibile (è supportato il formato .xlsx)');
      }
      const ws = wb.worksheets[0];
      if (!ws) throw invalid('Il file Excel non contiene fogli');
      ws.eachRow({ includeEmpty: false }, (row) => {
        const values = (row.values as unknown[]).slice(1).map((v: any) => (v && typeof v === 'object' && 'result' in v ? v.result : v && typeof v === 'object' && 'text' in v ? v.text : v && typeof v === 'object' && 'richText' in v ? v.richText.map((t: any) => t.text).join('') : v));
        if (!headers.length) headers = values.map((v) => String(v ?? '').trim());
        else rows.push(values);
      });
    } else throw invalid('Formato non supportato: carica un file .xlsx o .csv');
    headers = headers.map((h, i) => String(h ?? '').trim() || `Colonna ${i + 1}`);
    rows = rows.filter((r) => r.some((v) => v != null && String(v).trim() !== ''));
    if (!headers.length || !rows.length) throw invalid('Il file non contiene righe di dati');
    if (rows.length > MAX_ROWS) throw invalid(`Il file contiene ${rows.length} righe: il massimo per singola importazione è ${MAX_ROWS}`);
    // normalizza i valori per il salvataggio JSON
    const jsonRows = rows.map((r) => headers.map((_, i) => {
      const v = r[i];
      return v instanceof Date ? v.toISOString() : v == null ? null : typeof v === 'number' ? v : String(v);
    }));
    const suggested: Record<string, string> = {};
    for (const f of FIELDS[target]) {
      const h = headers.find((x) => f.aliases.includes(norm(x)) || norm(x) === norm(f.label));
      if (h) suggested[f.key] = h;
    }
    const c = ctx();
    const job = await db().importJob.create({
      data: { tenantId: c.tenantId, companyId: c.companyId, target, fileName: name, headers, rows: jsonRows as any, mapping: suggested, totalRows: jsonRows.length, createdById: c.user.id },
    });
    return { id: job.id, target, fileName: name, headers, sample: jsonRows.slice(0, 8), totalRows: jsonRows.length, suggestedMapping: suggested, fields: FIELDS[target] };
  }

  async get(id: string) {
    const job = await this.find(id);
    const rows = job.rows as unknown[][];
    return { id: job.id, target: job.target, fileName: job.fileName, status: job.status, headers: job.headers, mapping: job.mapping, totalRows: job.totalRows, validRows: job.validRows, importedRows: job.importedRows, errors: (job.errors as unknown[]).slice(0, 500), sample: rows.slice(0, 8), fields: FIELDS[job.target as Target] };
  }

  private async find(id: string) {
    const job = await db().importJob.findFirst({ where: { id, companyId: ctx().companyId } });
    if (!job) throw notFound('Importazione non trovata');
    this.assertTarget(job.target);
    return job;
  }

  async validate(id: string, mapping: Record<string, string>, options: { dateFormat?: string }) {
    const job = await this.find(id);
    if (job.status === 'imported' || job.status === 'reverted') throw new AppError('Questa importazione è già stata completata');
    const r = await this.run(job, mapping, options);
    await db().importJob.update({ where: { id }, data: { mapping, errors: r.errors, validRows: r.normalized.length, status: 'validated' } });
    return {
      id, totalRows: r.totalRows, validRows: r.normalized.length, errorRows: r.errors.length, duplicates: r.duplicates,
      totalAmount: r.totalAmount, errors: r.errors.slice(0, 300), preview: r.normalized.slice(0, 20),
    };
  }

  /** Validazione completa: decodifica, controlli riga per riga, rilevamento duplicati. Non scrive nulla. */
  private async run(job: { id: string; target: string; headers: unknown; rows: unknown }, mapping: Record<string, string>, options: { dateFormat?: string }) {
    const target = job.target as Target;
    const headers = job.headers as string[];
    const fields = FIELDS[target];
    for (const f of fields) if (f.required && !mapping[f.key]) throw invalid(`Associa una colonna al campo obbligatorio "${f.label}"`);
    for (const h of Object.values(mapping)) if (h && !headers.includes(h)) throw invalid(`Colonna "${h}" non presente nel file`);
    const col = (k: string) => (mapping[k] ? headers.indexOf(mapping[k]) : -1);
    const c = ctx();

    // Tabelle di decodifica
    const [projects, subprojects, costCats, revCats, suppliers, customers, centers] = await Promise.all([
      db().project.findMany({ where: { companyId: c.companyId, deletedAt: null }, select: { id: true, code: true, status: true } }),
      db().subproject.findMany({ where: { companyId: c.companyId, deletedAt: null }, select: { id: true, code: true, projectId: true } }),
      db().costCategory.findMany({ where: { companyId: c.companyId, deletedAt: null }, select: { id: true, code: true, name: true } }),
      db().revenueCategory.findMany({ where: { companyId: c.companyId, deletedAt: null }, select: { id: true, code: true, name: true } }),
      db().supplier.findMany({ where: { companyId: c.companyId, deletedAt: null }, select: { id: true, code: true, name: true, vatNumber: true } }),
      db().customer.findMany({ where: { companyId: c.companyId, deletedAt: null }, select: { id: true, code: true, name: true, vatNumber: true } }),
      db().costCenter.findMany({ where: { companyId: c.companyId, deletedAt: null }, select: { id: true, code: true } }),
    ]);
    const byCode = <T extends { code: string }>(arr: T[], v: string) => arr.find((x) => x.code.toLowerCase() === v.toLowerCase());
    const party = <T extends { code: string; name: string; vatNumber: string | null }>(arr: T[], v: string) => {
      const s = v.trim().toLowerCase();
      const vat = s.replace(/^it/, '').replace(/\s/g, '');
      return arr.find((x) => x.vatNumber && x.vatNumber.replace(/^IT/i, '') === vat) ?? arr.find((x) => x.code.toLowerCase() === s) ?? arr.find((x) => x.name.toLowerCase() === s);
    };
    const existingHashes = new Set(
      (target === 'costs'
        ? await db().cost.findMany({ where: { companyId: c.companyId, deletedAt: null, rowHash: { not: null } }, select: { rowHash: true } })
        : await db().revenue.findMany({ where: { companyId: c.companyId, deletedAt: null, rowHash: { not: null } }, select: { rowHash: true } })
      ).map((r) => r.rowHash),
    );
    const seen = new Set<string>();
    const rows = job.rows as unknown[][];
    const errors: { row: number; messages: string[] }[] = [];
    const normalized: Record<string, unknown>[] = [];
    let duplicates = 0;
    let total = 0;
    rows.forEach((r, i) => {
      const line = i + 2; // riga 1 = intestazione
      const get = (k: string) => (col(k) >= 0 ? r[col(k)] : null);
      const str = (k: string) => {
        const v = get(k);
        return v == null ? '' : String(v).trim();
      };
      const msgs: string[] = [];
      let date = parseDate(get('date'));
      if (!date && options.dateFormat === 'mdy') {
        const m = str('date').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) date = parseDate(`${m[2]}/${m[1]}/${m[3]}`);
      }
      if (!date) msgs.push(`Data non valida: "${str('date')}"`);
      const amount = parseAmount(get('amount'));
      if (amount == null) msgs.push(`Importo non valido: "${str('amount')}"`);
      else if (Math.abs(amount) > 1e12) msgs.push('Importo fuori scala');
      const description = str('description');
      if (!description) msgs.push('Descrizione mancante');
      const out: Record<string, unknown> = { line, date, amount, description: description.slice(0, 255), documentNumber: str('documentNumber') || null };
      for (const k of ['dueDate', 'settledAt'] as const) {
        if (!str(k)) continue;
        const d = parseDate(get(k));
        if (!d) msgs.push(`${k === 'dueDate' ? 'Scadenza' : target === 'costs' ? 'Data pagamento' : 'Data incasso'} non valida: "${str(k)}"`);
        else out[k] = d;
      }
      const pc = str('projectCode');
      if (pc) {
        const p = byCode(projects, pc);
        if (!p) msgs.push(`Commessa "${pc}" inesistente`);
        else if (p.status === 'chiusa') msgs.push(`Commessa "${pc}" chiusa`);
        else out.projectId = p.id;
      }
      const sc = str('subprojectCode');
      if (sc) {
        const s = subprojects.find((x) => x.code.toLowerCase() === sc.toLowerCase() && x.projectId === out.projectId);
        if (!s) msgs.push(`Sottocommessa "${sc}" inesistente per la commessa indicata`);
        else out.subprojectId = s.id;
      }
      const cc = str('categoryCode');
      if (cc) {
        const cat = target === 'costs' ? byCode(costCats, cc) ?? costCats.find((x) => x.name.toLowerCase() === cc.toLowerCase()) : byCode(revCats, cc) ?? revCats.find((x) => x.name.toLowerCase() === cc.toLowerCase());
        if (!cat) msgs.push(`Categoria "${cc}" inesistente`);
        else out.categoryId = cat.id;
      }
      if (target === 'costs') {
        const s = str('supplier');
        if (s) {
          const sup = party(suppliers, s);
          if (!sup) msgs.push(`Fornitore "${s}" non trovato in anagrafica`);
          else out.supplierId = sup.id;
        }
        const ccc = str('costCenterCode');
        if (ccc) {
          const cen = byCode(centers, ccc);
          if (!cen) msgs.push(`Centro di costo "${ccc}" inesistente`);
          else out.costCenterId = cen.id;
        }
      } else {
        const s = str('customer');
        if (s) {
          const cu = party(customers, s);
          if (!cu) msgs.push(`Cliente "${s}" non trovato in anagrafica`);
          else out.customerId = cu.id;
        }
        const k = str('kind').toLowerCase();
        if (k) {
          if (!['fattura', 'sal', 'variante', 'altro'].includes(k)) msgs.push(`Tipo "${k}" non ammesso`);
          else out.kind = k;
        }
        const inv = str('invoiced').toLowerCase();
        if (inv) out.invoiced = ['si', 'sì', 'yes', 'true', '1', 'x', 's'].includes(inv);
      }
      if (msgs.length) {
        errors.push({ row: line, messages: msgs });
        return;
      }
      const hash = createHash('sha256').update([target, date, amount!.toFixed(2), description.toLowerCase(), out.documentNumber ?? '', out.projectId ?? '', out.supplierId ?? out.customerId ?? ''].join('|')).digest('hex');
      out.rowHash = hash;
      out.duplicate = existingHashes.has(hash) || seen.has(hash);
      if (out.duplicate) duplicates++;
      seen.add(hash);
      total += Math.round(amount! * 100);
      normalized.push(out);
    });
    return { totalRows: rows.length, normalized, errors, duplicates, totalAmount: total / 100 };
  }

  async confirm(id: string, skipDuplicates: boolean) {
    const job = await this.find(id);
    if (job.status !== 'validated') throw new AppError('Valida prima il file');
    // Le righe vengono rivalidate sul server al momento della conferma: anagrafiche e duplicati potrebbero essere cambiati
    const result = await this.run(job, job.mapping as Record<string, string>, {});
    if (result.errors.length > 0) throw new AppError(`Ci sono ancora ${result.errors.length} righe con errori: correggi il file oppure le anagrafiche e ripeti la validazione.`);
    const all = result.normalized;
    const c = ctx();
    const toInsert = all.filter((r) => !(skipDuplicates && r.duplicate));
    const data = toInsert.map((r) => ({
      tenantId: c.tenantId, companyId: c.companyId, date: new Date(`${r.date}T00:00:00Z`), amount: new Prisma.Decimal(String(r.amount)), description: r.description as string,
      documentNumber: (r.documentNumber as string) ?? null, origin: 'import', projectId: (r.projectId as string) ?? null, subprojectId: (r.subprojectId as string) ?? null,
      categoryId: (r.categoryId as string) ?? null, importJobId: id,
      dueDate: r.dueDate ? new Date(`${r.dueDate}T00:00:00Z`) : null,
      ...(job.target === 'costs' ? { paidAt: r.settledAt ? new Date(`${r.settledAt}T00:00:00Z`) : null } : { collectedAt: r.settledAt ? new Date(`${r.settledAt}T00:00:00Z`) : null }), rowHash: r.rowHash as string, createdById: c.user.id, updatedById: c.user.id,
      ...(job.target === 'costs' ? { supplierId: (r.supplierId as string) ?? null, costCenterId: (r.costCenterId as string) ?? null } : { customerId: (r.customerId as string) ?? null, kind: (r.kind as string) ?? 'fattura', invoiced: (r.invoiced as boolean) ?? true }),
    }));
    for (let i = 0; i < data.length; i += 1000) {
      if (job.target === 'costs') await db().cost.createMany({ data: data.slice(i, i + 1000) as any });
      else await db().revenue.createMany({ data: data.slice(i, i + 1000) as any });
    }
    await db().importJob.update({ where: { id }, data: { status: 'imported', importedRows: data.length, rows: [] } });
    await this.audit.log('import', job.target, id, undefined, { file: job.fileName, rows: data.length, skippedDuplicates: all.length - data.length });
    return { imported: data.length, skipped: all.length - data.length };
  }

  async revert(id: string) {
    const job = await this.find(id);
    if (job.status !== 'imported') throw new AppError('Si possono annullare solo importazioni completate');
    const now = new Date();
    const res = job.target === 'costs'
      ? await db().cost.updateMany({ where: { importJobId: id, deletedAt: null }, data: { deletedAt: now, updatedById: ctx().user.id } })
      : await db().revenue.updateMany({ where: { importJobId: id, deletedAt: null }, data: { deletedAt: now, updatedById: ctx().user.id } });
    await db().importJob.update({ where: { id }, data: { status: 'reverted' } });
    await this.audit.log('import_revert', job.target, id, undefined, { rows: res.count });
    return { reverted: res.count };
  }
}
