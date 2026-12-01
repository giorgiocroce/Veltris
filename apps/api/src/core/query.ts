import type { ListQuery } from './resource.service';

export function parseListQuery(q: Record<string, any>): ListQuery {
  const filters: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) if (k.startsWith('f.')) filters[k.slice(2)] = String(v);
  return { page: Number(q.page) || 1, pageSize: Number(q.pageSize) || 25, sort: q.sort, dir: q.dir, q: q.q, filters };
}

export function fileHeaders(res: any, filename: string, type: string) {
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/[^\w.\-]+/g, '_')}"`);
}

export const MIME = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  pdf: 'application/pdf',
};
