import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import PdfPrinter from 'pdfmake';
import type { TDocumentDefinitions, Content } from 'pdfmake/interfaces';

export interface Column {
  header: string;
  key: string;
  type?: 'text' | 'money' | 'number' | 'percent' | 'date';
  width?: number;
}

const NAVY = '#101C32';
const BLUE = '#2563EB';

const fonts = {
  Helvetica: { normal: 'Helvetica', bold: 'Helvetica-Bold', italics: 'Helvetica-Oblique', bolditalics: 'Helvetica-BoldOblique' },
};

const eur = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n);
const num = (n: number) => new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 }).format(n);

@Injectable()
export class ExportService {
  async xlsx(title: string, columns: Column[], rows: Record<string, unknown>[], meta?: string[]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'VELTRIS';
    wb.created = new Date();
    const ws = wb.addWorksheet(title.slice(0, 31).replace(/[\\/*?:[\]]/g, ' '));
    let r = 1;
    ws.getCell(r, 1).value = title;
    ws.getCell(r, 1).font = { bold: true, size: 14, color: { argb: 'FF101C32' } };
    r++;
    for (const m of meta ?? []) {
      ws.getCell(r, 1).value = m;
      ws.getCell(r, 1).font = { size: 9, color: { argb: 'FF64748B' } };
      r++;
    }
    r++;
    const headerRow = ws.getRow(r);
    columns.forEach((c, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = c.header;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF101C32' } };
      ws.getColumn(i + 1).width = c.width ?? (c.type === 'money' ? 16 : c.type === 'date' ? 12 : 24);
    });
    ws.views = [{ state: 'frozen', ySplit: r }];
    for (const row of rows) {
      r++;
      const xr = ws.getRow(r);
      columns.forEach((c, i) => {
        const v = row[c.key];
        const cell = xr.getCell(i + 1);
        if (v == null || v === '') return;
        if (c.type === 'money' || c.type === 'number' || c.type === 'percent') {
          cell.value = Number(v);
          cell.numFmt = c.type === 'money' ? '#,##0.00 [$€-410]' : c.type === 'percent' ? '0.0"%"' : '#,##0.##';
        } else if (c.type === 'date') {
          const s = String(v).slice(0, 10);
          cell.value = new Date(`${s}T00:00:00Z`);
          cell.numFmt = 'dd/mm/yyyy';
        } else cell.value = String(v);
      });
    }
    ws.autoFilter = { from: { row: r - rows.length, column: 1 }, to: { row: r - rows.length, column: columns.length } };
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  csv(columns: Column[], rows: Record<string, unknown>[]): Buffer {
    const esc = (v: unknown) => {
      const s = v == null ? '' : String(v);
      return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [columns.map((c) => esc(c.header)).join(';')];
    for (const row of rows) {
      lines.push(
        columns
          .map((c) => {
            const v = row[c.key];
            if (v == null) return '';
            if (c.type === 'money' || c.type === 'number' || c.type === 'percent') return esc(String(Number(v)).replace('.', ','));
            if (c.type === 'date') return esc(String(v).slice(0, 10).split('-').reverse().join('/'));
            return esc(v);
          })
          .join(';'),
      );
    }
    // BOM per l'apertura corretta in Excel con le lettere accentate
    return Buffer.from('﻿' + lines.join('\r\n'), 'utf8');
  }

  async pdf(opts: { title: string; subtitle?: string; company: string; meta?: string[]; columns?: Column[]; rows?: Record<string, unknown>[]; kpis?: { label: string; value: string }[]; sections?: { title: string; columns: Column[]; rows: Record<string, unknown>[] }[]; landscape?: boolean }): Promise<Buffer> {
    const printer = new PdfPrinter(fonts);
    const fmt = (c: Column, v: unknown) => {
      if (v == null || v === '') return '';
      if (c.type === 'money') return eur(Number(v));
      if (c.type === 'number') return num(Number(v));
      if (c.type === 'percent') return `${num(Number(v))}%`;
      if (c.type === 'date') return String(v).slice(0, 10).split('-').reverse().join('/');
      return String(v);
    };
    const table = (columns: Column[], rows: Record<string, unknown>[]): Content => ({
      table: {
        headerRows: 1,
        widths: columns.map((c) => (c.type === 'money' || c.type === 'date' || c.type === 'number' || c.type === 'percent' ? 'auto' : '*')),
        body: [
          columns.map((c) => ({ text: c.header, bold: true, color: 'white', fillColor: NAVY, fontSize: 8, alignment: c.type && c.type !== 'text' && c.type !== 'date' ? 'right' : 'left' })),
          ...rows.map((r) => columns.map((c) => ({ text: fmt(c, r[c.key]), fontSize: 8, alignment: c.type && c.type !== 'text' && c.type !== 'date' ? 'right' : 'left' }))),
        ],
      },
      layout: { hLineWidth: () => 0.5, vLineWidth: () => 0, hLineColor: () => '#E2E8F0', fillColor: (i: number) => (i > 0 && i % 2 === 0 ? '#F8FAFC' : null), paddingTop: () => 3, paddingBottom: () => 3 },
    });
    const content: Content[] = [
      { columns: [{ text: 'VELTRIS', bold: true, color: NAVY, fontSize: 16 }, { text: opts.company, alignment: 'right', color: '#64748B', fontSize: 9, margin: [0, 4, 0, 0] }] },
      { canvas: [{ type: 'line', x1: 0, y1: 4, x2: opts.landscape ? 760 : 515, y2: 4, lineWidth: 2, lineColor: BLUE }] },
      { text: opts.title, bold: true, fontSize: 14, color: NAVY, margin: [0, 12, 0, 2] },
    ];
    if (opts.subtitle) content.push({ text: opts.subtitle, fontSize: 9, color: '#475569', margin: [0, 0, 0, 4] });
    for (const m of opts.meta ?? []) content.push({ text: m, fontSize: 8, color: '#64748B' });
    if (opts.kpis?.length) {
      content.push({
        margin: [0, 10, 0, 6],
        table: { widths: opts.kpis.map(() => '*'), body: [opts.kpis.map((k) => ({ stack: [{ text: k.label, fontSize: 7, color: '#64748B' }, { text: k.value, bold: true, fontSize: 11, color: NAVY }], fillColor: '#F1F5F9', margin: [6, 6, 6, 6] }))] },
        layout: { hLineWidth: () => 0, vLineWidth: () => 2, vLineColor: () => '#FFFFFF' },
      });
    }
    if (opts.columns && opts.rows) {
      content.push({ text: ' ', fontSize: 4 });
      content.push(table(opts.columns, opts.rows));
    }
    for (const s of opts.sections ?? []) {
      content.push({ text: s.title, bold: true, fontSize: 10, color: NAVY, margin: [0, 12, 0, 4] });
      content.push(table(s.columns, s.rows));
    }
    const doc: TDocumentDefinitions = {
      pageSize: 'A4',
      pageOrientation: opts.landscape ? 'landscape' : 'portrait',
      pageMargins: [40, 40, 40, 40],
      defaultStyle: { font: 'Helvetica', fontSize: 9 },
      info: { title: opts.title, creator: 'VELTRIS' },
      content,
      footer: (page: number, pages: number) => ({
        columns: [
          { text: `Generato il ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}`, fontSize: 7, color: '#94A3B8', margin: [40, 10, 0, 0] },
          { text: `Pagina ${page} di ${pages}`, alignment: 'right', fontSize: 7, color: '#94A3B8', margin: [0, 10, 40, 0] },
        ],
      }),
    };
    const pdf = printer.createPdfKitDocument(doc);
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      pdf.on('data', (c: Buffer) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);
      pdf.end();
    });
  }
}
