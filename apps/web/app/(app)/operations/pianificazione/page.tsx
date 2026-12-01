'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fmtDate } from '@veltris/shared';
import { api, qs } from '@/lib/api';
import { TASK_STATUS } from '@/lib/labels';
import { Card, cx, Empty, ErrorBox, Field, PageHeader, Spinner } from '@/components/ui';
import { RefSelect } from '@/components/resource';

const COLORS: Record<string, string> = { da_fare: 'bg-slate-400', in_corso: 'bg-electric', completata: 'bg-emerald-500', bloccata: 'bg-red-500' };

/** Diagramma di Gantt delle attività: barre per periodo pianificato, colore per stato, linea di oggi. */
export default function PlanningPage() {
  const [projectId, setProjectId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['planning', projectId], queryFn: () => api.get<any[]>(`/operations/planning${qs({ projectId })}`) });
  const model = useMemo(() => {
    const tasks = q.data ?? [];
    if (!tasks.length) return null;
    const start = Math.min(...tasks.map((t) => Date.parse(t.startDate)));
    const end = Math.max(...tasks.map((t) => Date.parse(t.endDate)));
    const from = new Date(start);
    from.setUTCDate(1);
    const to = new Date(end);
    to.setUTCMonth(to.getUTCMonth() + 1, 1);
    const span = to.getTime() - from.getTime();
    const months: { label: string; left: number; width: number }[] = [];
    for (let d = new Date(from); d < to; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const n = new Date(d);
      n.setUTCMonth(n.getUTCMonth() + 1);
      months.push({ label: d.toLocaleDateString('it-IT', { month: 'short', year: '2-digit', timeZone: 'UTC' }), left: ((d.getTime() - from.getTime()) / span) * 100, width: ((n.getTime() - d.getTime()) / span) * 100 });
    }
    const groups = new Map<string, { code: string; name: string; tasks: any[] }>();
    for (const t of tasks) {
      if (!groups.has(t.projectId)) groups.set(t.projectId, { code: t.project.code, name: t.project.name, tasks: [] });
      groups.get(t.projectId)!.tasks.push(t);
    }
    const pos = (iso: string) => ((Date.parse(iso) - from.getTime()) / span) * 100;
    const today = ((Date.now() - from.getTime()) / span) * 100;
    return { months, groups: [...groups.values()], pos, today, minWidth: Math.max(900, months.length * 70) };
  }, [q.data]);

  return (
    <>
      <PageHeader title="Pianificazione" subtitle="Attività pianificate delle commesse aperte, sospese e in offerta" />
      <Card padded={false}>
        <div className="flex flex-wrap items-end gap-4 border-b border-slate-100 px-4 py-3">
          <Field label="Commessa" className="w-72">
            <RefSelect resource="projects" value={projectId} onChange={setProjectId} placeholder="Tutte le commesse" />
          </Field>
          <div className="flex flex-wrap gap-3 pb-2 text-xs text-slate-600">
            {Object.entries(TASK_STATUS).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className={cx('h-2.5 w-2.5 rounded-sm', COLORS[k])} /> {v}
              </span>
            ))}
            <span className="flex items-center gap-1.5"><span className="h-3 w-px bg-red-500" /> Oggi</span>
          </div>
        </div>
        {q.isLoading ? (
          <Spinner />
        ) : q.isError ? (
          <div className="p-4"><ErrorBox error={q.error} /></div>
        ) : !model ? (
          <Empty title="Nessuna attività con date pianificate" />
        ) : (
          <div className="overflow-x-auto">
            <div style={{ minWidth: model.minWidth }}>
              <div className="flex border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase text-slate-500">
                <div className="w-72 shrink-0 px-4 py-2">Attività</div>
                <div className="relative flex-1">
                  {model.months.map((m) => (
                    <div key={m.left} className="absolute top-0 h-full border-l border-slate-200 px-1.5 py-2" style={{ left: `${m.left}%`, width: `${m.width}%` }}>
                      {m.label}
                    </div>
                  ))}
                </div>
              </div>
              {model.groups.map((g) => (
                <div key={g.code}>
                  <div className="border-b border-slate-100 bg-slate-50/50 px-4 py-1.5 text-xs font-semibold text-navy">
                    {g.code} · {g.name}
                  </div>
                  {g.tasks.map((t) => {
                    const left = model.pos(t.startDate);
                    const width = Math.max(0.6, model.pos(t.endDate) - left);
                    return (
                      <div key={t.id} className="flex border-b border-slate-100 text-sm hover:bg-slate-50">
                        <div className="w-72 shrink-0 truncate px-4 py-1.5" title={t.title}>
                          {t.title}
                          <div className="text-[11px] text-slate-400">{t.assignee ? `${t.assignee.firstName} ${t.assignee.lastName}` : 'Non assegnata'}</div>
                        </div>
                        <div className="relative flex-1">
                          {model.months.map((m) => <div key={m.left} className="absolute top-0 h-full border-l border-slate-100" style={{ left: `${m.left}%` }} />)}
                          {model.today >= 0 && model.today <= 100 && <div className="absolute top-0 z-10 h-full w-px bg-red-500" style={{ left: `${model.today}%` }} />}
                          <div
                            className={cx('absolute top-1/2 h-5 -translate-y-1/2 overflow-hidden rounded', COLORS[t.status] ?? 'bg-slate-400', 'opacity-25')}
                            style={{ left: `${left}%`, width: `${width}%` }}
                          />
                          <div
                            className={cx('absolute top-1/2 h-5 -translate-y-1/2 rounded', COLORS[t.status] ?? 'bg-slate-400')}
                            style={{ left: `${left}%`, width: `${(width * Number(t.progress ?? 0)) / 100}%` }}
                            title={`${t.title}: ${fmtDate(t.startDate)} → ${fmtDate(t.endDate)}, ${t.progress ?? 0}%`}
                          />
                          <span className="absolute top-1/2 -translate-y-1/2 pl-1 text-[11px] text-slate-600" style={{ left: `calc(${left + width}% + 4px)` }}>
                            {Number(t.progress ?? 0)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
