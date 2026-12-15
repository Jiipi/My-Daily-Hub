import * as React from 'react';
import { cn } from '@/lib/cn';

export type StatTileTone = 'default' | 'accent' | 'success' | 'warning' | 'danger';

interface StatTileProps {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: StatTileTone;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

const TONE_STYLES: Record<StatTileTone, { box: string; icon: string; val: string }> = {
  default: {
    box: 'border-border bg-surface hover:border-border-strong',
    icon: 'bg-surface-2 text-ink-secondary',
    val: 'text-ink'
  },
  accent: {
    box: 'border-accent/35 bg-accent-soft/45 hover:border-accent/60',
    icon: 'bg-accent-soft text-accent-soft-fg',
    val: 'text-accent-soft-fg'
  },
  success: {
    box: 'border-status-success/35 bg-status-success-soft/45 hover:border-status-success/60',
    icon: 'bg-status-success-soft text-status-success-fg',
    val: 'text-status-success-fg'
  },
  warning: {
    box: 'border-status-warning/40 bg-status-warning-soft/45 hover:border-status-warning/65',
    icon: 'bg-status-warning-soft text-status-warning-fg',
    val: 'text-status-warning-fg'
  },
  danger: {
    box: 'border-status-danger/35 bg-status-danger-soft/45 hover:border-status-danger/60',
    icon: 'bg-status-danger-soft text-status-danger-fg',
    val: 'text-status-danger-fg'
  }
};

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  active = false,
  onClick,
  className
}: StatTileProps) {
  const s = TONE_STYLES[tone];
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'min-w-0 rounded-[var(--radius-lg)] border p-3 sm:p-3.5 text-left transition-all duration-120 shadow-[var(--shadow-card),var(--card-inset-highlight)]',
        s.box,
        onClick && 'cursor-pointer active:translate-y-px',
        active && 'ring-2 ring-accent/55 border-accent',
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted truncate">
          {label}
        </span>
        {icon && (
          <span
            aria-hidden="true"
            className={cn('size-6 rounded-md flex items-center justify-center shrink-0', s.icon)}
          >
            {icon}
          </span>
        )}
      </div>
      <div
        className={cn(
          'mt-1.5 font-display text-xl sm:text-2xl font-semibold tabular-nums leading-tight truncate',
          s.val
        )}
      >
        {value}
      </div>
      {hint && <p className="mt-0.5 text-[11px] text-ink-secondary truncate">{hint}</p>}
    </Comp>
  );
}
