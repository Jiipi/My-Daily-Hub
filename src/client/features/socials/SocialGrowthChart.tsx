import { useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatCompactNumberVi } from '../../../shared/social-platforms';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import type { SocialMetricSnapshot } from '../../../shared/types';

type MetricKey = 'primary' | 'secondary' | 'tertiary';
type ChartRange = '7d' | '30d' | '90d' | 'all';

interface SocialGrowthChartProps {
  snapshots: SocialMetricSnapshot[];
  metricLabels: {
    primary: string;
    secondary: string;
    tertiary: string;
  };
}

function getMetricValue(snap: SocialMetricSnapshot, key: MetricKey): number {
  if (key === 'secondary') return snap.metricSecondary;
  if (key === 'tertiary') return snap.metricTertiary;
  return snap.metricPrimary;
}

function daysBetweenIso(a: string, b: string): number {
  const t1 = Date.parse(`${a}T00:00:00Z`);
  const t2 = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return Math.max(0, Math.round((t2 - t1) / 86_400_000));
}

function subtractDaysIso(isoDate: string, days: number): string {
  return addDaysVn(isoDate, -days);
}

export function SocialGrowthChart({ snapshots, metricLabels }: SocialGrowthChartProps) {
  const [metricKey, setMetricKey] = useState<MetricKey>('primary');
  const [range, setRange] = useState<ChartRange>('30d');

  const sortedAll = useMemo(
    () => [...snapshots].sort((a, b) => a.dateVn.localeCompare(b.dateVn)),
    [snapshots]
  );

  const points = useMemo(() => {
    if (sortedAll.length === 0) return [];
    if (range === 'all') return sortedAll;
    const latestDate = sortedAll[sortedAll.length - 1].dateVn;
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    const cutoff = subtractDaysIso(latestDate, days);
    const filtered = sortedAll.filter((s) => s.dateVn >= cutoff);
    return filtered.length >= 2 ? filtered : sortedAll.slice(-Math.min(sortedAll.length, 7));
  }, [sortedAll, range]);

  const activeLabel = metricLabels[metricKey];

  const stats = useMemo(() => {
    if (points.length === 0) return null;
    const vals = points.map((p) => getMetricValue(p, metricKey));
    const first = points[0];
    const last = points[points.length - 1];
    const diff = getMetricValue(last, metricKey) - getMetricValue(first, metricKey);
    const daySpan = Math.max(1, daysBetweenIso(first.dateVn, last.dateVn));
    const avgPerDay = points.length >= 2 ? diff / daySpan : 0;
    const peak = Math.max(...vals);
    const min = Math.min(...vals);
    return { first, last, diff, avgPerDay, peak, min };
  }, [points, metricKey]);

  return (
    <div className="rounded-[8px] border border-border bg-surface p-3.5 space-y-3">
      {/* Header controls: metric selector + range selector */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-[6px] border border-border bg-bg p-0.5"
          role="group"
          aria-label="Chọn chỉ số vẽ biểu đồ"
        >
          {(
            [
              { key: 'primary', label: metricLabels.primary },
              { key: 'secondary', label: metricLabels.secondary },
              { key: 'tertiary', label: metricLabels.tertiary }
            ] as const
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              aria-pressed={metricKey === opt.key}
              onClick={() => setMetricKey(opt.key)}
              className={cn(
                'rounded-[4px] px-2 py-1 text-xs font-medium transition-colors cursor-pointer truncate max-w-[130px]',
                metricKey === opt.key
                  ? 'bg-surface text-ink border border-border'
                  : 'text-ink-muted hover:text-ink border border-transparent'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div
          className="inline-flex items-center gap-0.5 rounded-[6px] border border-border bg-bg p-0.5 self-start sm:self-auto"
          role="group"
          aria-label="Chọn khoảng thời gian"
        >
          {(
            [
              { key: '7d', label: '7N' },
              { key: '30d', label: '30N' },
              { key: '90d', label: '90N' },
              { key: 'all', label: 'Tất cả' }
            ] as const
          ).map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={range === r.key}
              onClick={() => setRange(r.key)}
              className={cn(
                'rounded-[4px] px-2 py-1 font-mono text-xs font-medium transition-colors cursor-pointer',
                range === r.key
                  ? 'bg-surface text-ink border border-border'
                  : 'text-ink-muted hover:text-ink border border-transparent'
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {points.length < 2 || !stats ? (
        <div className="rounded-[6px] border border-dashed border-border bg-bg/60 p-4 text-center space-y-1">
          <p className="text-xs font-medium text-ink-secondary">
            Cần ít nhất 2 mốc ngày để vẽ biểu đồ {activeLabel}.
          </p>
          <p className="text-xs text-ink-muted">
            Bấm Đồng bộ, lưu bảng Check-in 10s, hoặc thêm mốc trực tiếp bên dưới.
          </p>
        </div>
      ) : (
        <>
          {/* 4 compact KPI summary stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 rounded-[6px] border border-border bg-bg/60 divide-y sm:divide-y-0 sm:divide-x divide-border">
            <div className="px-2.5 py-2 space-y-0.5">
              <p className="text-[11px] text-ink-muted">Biến động kỳ</p>
              <p
                className={cn(
                  'font-mono text-xs font-semibold tabular-nums',
                  stats.diff > 0
                    ? 'text-status-success-fg'
                    : stats.diff < 0
                      ? 'text-status-danger-fg'
                      : 'text-ink'
                )}
              >
                {stats.diff > 0 ? `+${formatCompactNumberVi(stats.diff)}` : formatCompactNumberVi(stats.diff)}
              </p>
            </div>
            <div className="px-2.5 py-2 space-y-0.5">
              <p className="text-[11px] text-ink-muted">TB / ngày</p>
              <p className="font-mono text-xs font-semibold tabular-nums text-ink">
                {stats.avgPerDay > 0 ? '+' : ''}
                {Math.abs(stats.avgPerDay) >= 10
                  ? formatCompactNumberVi(Math.round(stats.avgPerDay))
                  : stats.avgPerDay.toFixed(1).replace(/\.0$/, '')}
              </p>
            </div>
            <div className="px-2.5 py-2 space-y-0.5">
              <p className="text-[11px] text-ink-muted">Đỉnh kỳ</p>
              <p className="font-mono text-xs font-semibold tabular-nums text-ink">
                {formatCompactNumberVi(stats.peak)}
              </p>
            </div>
            <div className="px-2.5 py-2 space-y-0.5">
              <p className="text-[11px] text-ink-muted">Số mốc</p>
              <p className="font-mono text-xs font-semibold tabular-nums text-ink">
                {points.length} ngày
              </p>
            </div>
          </div>

          {(() => {
            const width = 460;
            const height = 152;
            const padX = 14;
            const padY = 16;
            const span = Math.max(1, stats.peak - stats.min);

            const coords = points.map((p, idx) => {
              const val = getMetricValue(p, metricKey);
              const x = padX + (idx / Math.max(1, points.length - 1)) * (width - padX * 2);
              const y = height - padY - ((val - stats.min) / span) * (height - padY * 2);
              return { x, y, val, snap: p };
            });

            const linePath = coords
              .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
              .join(' ');
            const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

            return (
              <>
                <svg
                  viewBox={`0 0 ${width} ${height}`}
                  role="img"
                  aria-label={`Biểu đồ tăng trưởng ${activeLabel}`}
                  className="w-full h-36 overflow-visible"
                >
                  <line
                    x1={padX}
                    y1={padY}
                    x2={width - padX}
                    y2={padY}
                    stroke="var(--border)"
                    strokeDasharray="3 4"
                  />
                  <line
                    x1={padX}
                    y1={height / 2}
                    x2={width - padX}
                    y2={height / 2}
                    stroke="var(--border)"
                    strokeDasharray="3 4"
                    opacity="0.65"
                  />
                  <line
                    x1={padX}
                    y1={height - padY}
                    x2={width - padX}
                    y2={height - padY}
                    stroke="var(--border)"
                  />

                  <path d={areaPath} fill="var(--accent)" opacity="0.09" />
                  <path
                    d={linePath}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {coords.map((c) => (
                    <g key={c.snap.id}>
                      <circle
                        cx={c.x}
                        cy={c.y}
                        r={c.snap.note ? '4.2' : '3.2'}
                        fill={c.snap.note ? 'var(--accent)' : 'var(--surface)'}
                        stroke="var(--accent)"
                        strokeWidth="1.75"
                      >
                        <title>
                          {formatDdMmVn(c.snap.dateVn)}: {c.val.toLocaleString('vi-VN')}{' '}
                          {activeLabel}
                          {c.snap.note ? ` — ${c.snap.note}` : ''}
                        </title>
                      </circle>
                    </g>
                  ))}
                </svg>

                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-ink-muted px-0.5">
                  <span>
                    {formatDdMmVn(stats.first.dateVn)} ·{' '}
                    {formatCompactNumberVi(getMetricValue(stats.first, metricKey))}
                  </span>
                  <span>
                    {formatDdMmVn(stats.last.dateVn)} ·{' '}
                    {formatCompactNumberVi(getMetricValue(stats.last, metricKey))}
                  </span>
                </div>
              </>
            );
          })()}
        </>
      )}
    </div>
  );
}
