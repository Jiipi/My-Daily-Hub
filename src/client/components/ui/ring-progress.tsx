import * as React from 'react';
import { cn } from '@/lib/cn';

interface RingProgressProps {
  value: number; // 0..100
  size?: number;
  strokeWidth?: number;
  tone?: 'accent' | 'success' | 'warning' | 'danger';
  label?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

const STROKE_MAP = {
  accent: 'var(--accent)',
  success: 'var(--status-success)',
  warning: 'var(--status-warning)',
  danger: 'var(--status-danger)'
} as const;

export function RingProgress({
  value,
  size = 44,
  strokeWidth = 4,
  tone = 'accent',
  label,
  ariaLabel,
  className
}: RingProgressProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div
      role={ariaLabel ? 'progressbar' : undefined}
      aria-label={ariaLabel}
      aria-valuenow={ariaLabel ? Math.round(clamped) : undefined}
      aria-valuemin={ariaLabel ? 0 : undefined}
      aria-valuemax={ariaLabel ? 100 : undefined}
      style={{ width: size, height: size }}
      className={cn('relative inline-flex items-center justify-center shrink-0', className)}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={STROKE_MAP[tone]}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-260 ease-[var(--ease-out-quart)]"
        />
      </svg>
      {label !== undefined && (
        <span className="absolute inset-0 flex items-center justify-center font-mono text-[11px] font-semibold tabular-nums text-ink">
          {label}
        </span>
      )}
    </div>
  );
}
