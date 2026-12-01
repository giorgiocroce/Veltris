'use client';
import Link from 'next/link';
import { AlertTriangle, CalendarClock, ChevronRight } from 'lucide-react';
import { fmtDate, fmtEur, fmtNum, fmtPct } from '@veltris/shared';
import { DEADLINE_TYPES } from '@/lib/labels';
import { daysLabel } from '@/lib/format';
import { Badge, cx, Empty } from './ui';

export function deadlineTone(days: number) {
  return days < 0 ? 'red' : days <= 7 ? 'amber' : 'slate';
}
const daysFrom = (d: string) => Math.round((Date.parse(d.slice(0, 10)) - Date.parse(new Date().toISOString().slice(0, 10))) / 86400000);

export function DeadlineList({ items }: { items: any[] }) {
  if (!items.length) return <Empty title="Nessuna scadenza nei prossimi 30 giorni" />;
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((d) => {
        const days = d.daysLeft ?? daysFrom(d.dueDate);
        const body = (
          <div className="flex items-center gap-3 py-2">
            <CalendarClock className={cx('h-4 w-4 shrink-0', days < 0 ? 'text-red-500' : days <= 7 ? 'text-amber-500' : 'text-slate-400')} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm text-slate-800">{d.title}</div>
              <div className="text-[11px] text-slate-500">
                {DEADLINE_TYPES[d.type] ?? d.type} · {fmtDate(d.dueDate)}
              </div>
            </div>
            <Badge tone={deadlineTone(days) as any}>{daysLabel(days)}</Badge>
          </div>
        );
        return <li key={d.id}>{d.link ? <Link href={d.link} className="block hover:bg-slate-50">{body}</Link> : body}</li>;
      })}
    </ul>
  );
}

/** Tabella sintetica della redditività per commessa con barra di avanzamento. */
export function ProjectMarginTable({ rows, limit }: { rows: any[]; limit?: number }) {
  const data = limit ? rows.slice(0, limit) : rows;
  if (!data.length) return <Empty title="Nessuna commessa con movimenti" />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="py-2 pr-3">Commessa</th>
            <th className="py-2 pr-3 text-right">Ricavi</th>
            <th className="py-2 pr-3 text-right">Costi</th>
            <th className="py-2 pr-3 text-right">Margine</th>
            <th className="py-2 pr-3 text-right" title="Margine previsto a fine commessa: ricavo a vita intera meno costi sostenuti e costo a finire">A finire</th>
            <th className="py-2 pr-3">Avanzamento</th>
            <th className="py-2 text-right">Scost. costi</th>
          </tr>
        </thead>
        <tbody>
          {data.map((p) => (
            <tr key={p.id} className="border-b border-slate-100 last:border-0">
              <td className="max-w-[240px] py-2 pr-3">
                <Link href={`/operations/commesse/${p.id}`} className="block truncate font-medium text-navy hover:text-electric">
                  {p.code} <span className="font-normal text-slate-600">{p.name}</span>
                </Link>
              </td>
              <td className="tabular py-2 pr-3 text-right">{fmtEur(p.revenues, 0)}</td>
              <td className="tabular py-2 pr-3 text-right">{fmtEur(p.costs, 0)}</td>
              <td className={cx('tabular py-2 pr-3 text-right font-medium', p.marginPct == null ? 'text-slate-400' : p.marginPct < 0 ? 'text-red-600' : p.marginPct < 5 ? 'text-amber-600' : 'text-emerald-700')}>{fmtPct(p.marginPct)}</td>
              <td className={cx('tabular py-2 pr-3 text-right', p.forecast?.marginAtCompletionPct == null ? 'text-slate-400' : p.forecast.marginAtCompletionPct < 0 ? 'font-medium text-red-600' : p.forecast.marginAtCompletionPct < 5 ? 'text-amber-600' : 'text-emerald-700')}>{p.forecast ? fmtPct(p.forecast.marginAtCompletionPct) : 'n.d.'}</td>
              <td className="py-2 pr-3">
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-electric" style={{ width: `${Math.min(100, p.progress ?? 0)}%` }} />
                  </div>
                  <span className="tabular text-xs text-slate-500">{fmtNum(p.progress ?? 0, 0)}%</span>
                </div>
              </td>
              <td className={cx('tabular py-2 text-right text-xs', p.costVariancePct == null ? 'text-slate-400' : p.costVariancePct > 5 ? 'font-medium text-red-600' : p.costVariancePct > 0 ? 'text-amber-600' : 'text-emerald-700')}>
                {p.costVariancePct == null ? 'n.d.' : `${p.costVariancePct > 0 ? '+' : ''}${fmtNum(p.costVariancePct, 1)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LinkRow({ href, children, right }: { href: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-slate-50">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {right}
      <ChevronRight className="h-4 w-4 text-slate-300" />
    </Link>
  );
}

export function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
