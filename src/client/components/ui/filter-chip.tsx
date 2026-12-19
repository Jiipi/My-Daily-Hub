import * as React from 'react';
import { cn } from '@/lib/cn';

export interface FilterChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  count?: React.ReactNode;
}

export function FilterChip({
  active = false,
  count,
  className,
  children,
  type = 'button',
  ...props
}: FilterChipProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 min-h-9 sm:min-h-8 px-3 rounded-md border text-xs font-medium whitespace-nowrap transition-colors cursor-pointer select-none',
        active
          ? 'border-accent/45 bg-accent-soft text-accent-soft-fg font-semibold'
          : 'border-border bg-surface text-ink-secondary hover:bg-surface-2 hover:text-ink',
        className
      )}
      {...props}
    >
      {children}
      {count !== undefined && count !== null && (
        <span
          className={cn(
            'font-mono text-xs tabular-nums',
            active ? 'text-accent-soft-fg/90' : 'text-ink-muted'
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
