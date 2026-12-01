'use client';
import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, DatasetComponent, MarkLineComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, LegendComponent, DatasetComponent, MarkLineComponent, CanvasRenderer]);

export const PALETTE = ['#2563EB', '#101C32', '#94A3B8', '#0EA5E9', '#F59E0B', '#10B981', '#EF4444', '#8B5CF6'];

const eurShort = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} M€`;
  if (a >= 1e3) return `${(v / 1e3).toLocaleString('it-IT', { maximumFractionDigits: 0 })} k€`;
  return `${v.toLocaleString('it-IT')} €`;
};
export const eurAxis = eurShort;
export const eurTooltip = (v: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);

export function Chart({ option, height = 280 }: { option: echarts.EChartsCoreOption; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    inst.current = echarts.init(ref.current, undefined, { renderer: 'canvas' });
    const ro = new ResizeObserver(() => inst.current?.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      inst.current?.dispose();
    };
  }, []);
  useEffect(() => {
    inst.current?.setOption({ color: PALETTE, textStyle: { fontFamily: 'Inter, system-ui, sans-serif' }, animationDuration: 300, ...option }, true);
  }, [option]);
  return <div ref={ref} style={{ height, width: '100%' }} />;
}

/** Grafico ricavi/costi mensili con margine cumulato. */
export function EconomicTrend({ data, height = 280 }: { data: { month: string; revenues: number; costs: number; margin: number; cumulativeMargin?: number }[]; height?: number }) {
  const months = data.map((d) => {
    const [y, m] = d.month.split('-');
    return `${['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'][Number(m) - 1]} ${y.slice(2)}`;
  });
  return (
    <Chart
      height={height}
      option={{
        tooltip: { trigger: 'axis', valueFormatter: (v: number) => eurTooltip(v) },
        legend: { bottom: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: '#475569', fontSize: 11 } },
        grid: { left: 8, right: 8, top: 16, bottom: 36, containLabel: true },
        xAxis: { type: 'category', data: months, axisLine: { lineStyle: { color: '#CBD5E1' } }, axisLabel: { color: '#64748B', fontSize: 11 }, axisTick: { show: false } },
        yAxis: { type: 'value', axisLabel: { formatter: eurShort, color: '#64748B', fontSize: 11 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
        series: [
          { name: 'Ricavi', type: 'bar', data: data.map((d) => d.revenues), barMaxWidth: 16, itemStyle: { color: '#2563EB', borderRadius: [2, 2, 0, 0] } },
          { name: 'Costi', type: 'bar', data: data.map((d) => d.costs), barMaxWidth: 16, itemStyle: { color: '#101C32', borderRadius: [2, 2, 0, 0] } },
          ...(data[0]?.cumulativeMargin !== undefined ? [{ name: 'Margine cumulato', type: 'line', data: data.map((d) => d.cumulativeMargin), smooth: true, symbol: 'none', lineStyle: { width: 2, color: '#10B981' }, itemStyle: { color: '#10B981' } }] : []),
        ],
      }}
    />
  );
}
