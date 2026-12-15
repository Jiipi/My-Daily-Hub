import { useMemo } from 'react';
import { formatCompactNumberVi } from '../../../shared/social-platforms';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { SocialMetricSnapshot } from '../../../shared/types';

interface SocialGrowthChartProps {
  snapshots: SocialMetricSnapshot[];
  metricLabel: string;
}

export function SocialGrowthChart({ snapshots, metricLabel }: SocialGrowthChartProps) {
  const points = useMemo(() => {
    const sorted = [...snapshots].sort((a, b) => a.dateVn.localeCompare(b.dateVn));
    return sorted.slice(-30);
  }, [snapshots]);

  if (points.length < 2) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface-2/40 p-4 text-center space-y-1">
        <p className="text-xs font-medium text-ink-secondary">
          Cần ít nhất 2 ngày ghi nhận để vẽ biểu đồ tăng trưởng {metricLabel}.
        </p>
        <p className="text-[11px] text-ink-muted">
          Mỗi lần bấm Đồng bộ hoặc lưu Bảng Check-in, Nhịp sẽ tự động lưu 1 điểm dữ liệu theo ngày.
        </p>
      </div>
    );
  }

  const width = 420;
  const height = 148;
  const padX = 16;
  const padY = 18;
  const values = points.map((p) => p.metricPrimary);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x = padX + (idx / Math.max(1, points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.metricPrimary - minVal) / span) * (height - padY * 2);
    return { x, y, snap: p };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const first = points[0];
  const last = points[points.length - 1];
  const diff = last.metricPrimary - first.metricPrimary;

  return (
    <div className="rounded-2xl border border-border/80 bg-surface/80 dark:bg-surface-2/50 p-3.5 space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-ink-secondary">
          Tăng trưởng {metricLabel} ({points.length} mốc)
        </span>
        <span
          className={`font-mono text-[11px] font-semibold tabular-nums ${
            diff > 0
              ? 'text-status-success-fg'
              : diff < 0
                ? 'text-status-danger-fg'
                : 'text-ink-muted'
          }`}
        >
          {diff > 0 ? `+${formatCompactNumberVi(diff)}` : formatCompactNumberVi(diff)} từ{' '}
          {formatDdMmVn(first.dateVn)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Biểu đồ tăng trưởng ${metricLabel}`}
        className="w-full h-36 overflow-visible"
      >
        <defs>
          <linearGradient id="nhipSocialArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Subtle gridlines */}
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
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="var(--border)"
        />

        <path d={areaPath} fill="url(#nhipSocialArea)" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coords.map((c) => (
          <g key={c.snap.id}>
            <circle cx={c.x} cy={c.y} r="3.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2">
              <title>
                {formatDdMmVn(c.snap.dateVn)}: {c.snap.metricPrimary.toLocaleString('vi-VN')}{' '}
                {metricLabel}
              </title>
            </circle>
          </g>
        ))}
      </svg>

      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-ink-muted px-1">
        <span>
          {formatDdMmVn(first.dateVn)} · {formatCompactNumberVi(first.metricPrimary)}
        </span>
        <span>
          {formatDdMmVn(last.dateVn)} · {formatCompactNumberVi(last.metricPrimary)}
        </span>
      </div>
    </div>
  );
}
