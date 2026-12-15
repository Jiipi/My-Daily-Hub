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
    box: 'border-border/90 bento-card hover:border-border-strong',
    icon: 'bg-surface-2/90 text-ink-secondary ring-1 ring-border/70',
    val: 'text-ink'
  },
  accent: {
    box: 'border-accent/35 bg-gradient-to-br from-accent-soft/75 via-surface/90 to-surface/85 backdrop-blur-md hover:border-accent/65',
    icon: 'bg-accent/15 text-accent-soft-fg ring-1 ring-accent/25',
    val: 'text-accent-soft-fg'
  },
  success: {
    box: 'border-status-success/35 bg-gradient-to-br from-status-success-soft/75 via-surface/90 to-surface/85 backdrop-blur-md hover:border-status-success/65',
    icon: 'bg-status-success/15 text-status-success-fg ring-1 ring-status-success/25',
    val: 'text-status-success-fg'
  },
  warning: {
    box: 'border-status-warning/40 bg-gradient-to-br from-status-warning-soft/75 via-surface/90 to-surface/85 backdrop-blur-md hover:border-status-warning/65',
    icon: 'bg-status-warning/15 text-status-warning-fg ring-1 ring-status-warning/25',
    val: 'text-status-warning-fg'
  },
  danger: {
    box: 'border-status-danger/35 bg-gradient-to-br from-status-danger-soft/75 via-surface/90 to-surface/85 backdrop-blur-md hover:border-status-danger/65',
    icon: 'bg-status-danger/15 text-status-danger-fg ring-1 ring-status-danger/25',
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
        'min-w-0 rounded-[var(--radius-lg)] border p-3.5 sm:p-4 text-left transition-all duration-180 shadow-[var(--shadow-card),var(--card-inset-highlight)]',
        s.box,
        onClick && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover),var(--card-inset-highlight)] active:translate-y-0',
        active && 'ring-2 ring-accent/60 border-accent',
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted truncate">
          {label}
        </span>
        {icon && (
          <span
            aria-hidden="true"
            className={cn('size-7 rounded-xl flex items-center justify-center shrink-0', s.icon)}
          >
            {icon}
          </span>
        )}
      </div>
      <div
        className={cn(
          'mt-2 font-display text-2xl sm:text-[1.65rem] font-semibold tabular-nums leading-tight truncate',
          s.val
        )}
      >
        {value}
      </div>
      {hint && <p className="mt-1 text-[11px] text-ink-secondary truncate">{hint}</p>}
    </Comp>
  );
}
