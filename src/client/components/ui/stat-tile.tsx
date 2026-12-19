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

const TONE_STYLES: Record<StatTileTone, { icon: string; val: string }> = {
  default: {
    icon: 'text-ink-muted',
    val: 'text-ink'
  },
  accent: {
    icon: 'text-accent',
    val: 'text-ink'
  },
  success: {
    icon: 'text-status-success',
    val: 'text-status-success-fg'
  },
  warning: {
    icon: 'text-status-warning',
    val: 'text-status-warning-fg'
  },
  danger: {
    icon: 'text-status-danger',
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
      data-slot="stat-tile"
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'min-w-0 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-left transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-spring-out)]',
        onClick &&
          'cursor-pointer active:scale-[0.985] [@media(hover:hover)]:hover:border-border-strong [@media(hover:hover)]:hover:bg-surface-2/55',
        active && 'ring-1 ring-accent border-accent bg-accent-soft/30',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted truncate">
          {label}
        </span>
        {icon && (
          <span
            aria-hidden="true"
            className={cn('inline-flex items-center justify-center shrink-0 [&_svg]:size-3.5', s.icon)}
          >
            {icon}
          </span>
        )}
      </div>
      <div
        data-slot="stat-value"
        className={cn(
          'mt-1 font-display text-[22px] font-normal tracking-[-0.02em] tabular-nums leading-snug truncate',
          s.val
        )}
      >
        {value}
      </div>
      {hint && <p className="mt-0.5 text-xs text-ink-muted truncate">{hint}</p>}
    </Comp>
  );
}
