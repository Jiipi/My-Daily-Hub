import * as React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './button';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  children,
  compact = false,
  className
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-lg)] border border-dashed border-border-strong/75 bg-surface/70 flex flex-col items-center justify-center text-center',
        compact ? 'px-4 py-6 gap-2' : 'px-6 py-10 gap-3',
        className
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'rounded-[var(--radius-lg)] bg-surface-2 text-ink-muted flex items-center justify-center',
          compact ? 'size-9' : 'size-11'
        )}
      >
        {icon}
      </div>
      <div className="space-y-1 max-w-md">
        <p className={cn('font-semibold text-ink', compact ? 'text-sm' : 'text-base')}>{title}</p>
        {description && <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">{description}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center justify-center gap-2 pt-1">{action}</div>}
      {children}
    </div>
  );
}

interface ErrorStateProps {
  title: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  className?: string;
}

export function ErrorState({
  title,
  description = 'Kết nối tạm gián đoạn. Dữ liệu cục bộ vẫn an toàn.',
  onRetry,
  retryLabel = 'Thử lại',
  compact = false,
  className
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'rounded-[var(--radius-lg)] border border-status-danger/35 bg-status-danger-soft/35',
        compact
          ? 'px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2'
          : 'px-6 py-9 flex flex-col items-center text-center gap-3',
        className
      )}
    >
      <div className={cn('flex items-center gap-2.5', !compact && 'flex-col')}>
        <div
          aria-hidden="true"
          className={cn(
            'rounded-[var(--radius-md)] bg-status-danger-soft text-status-danger-fg flex items-center justify-center shrink-0',
            compact ? 'size-8' : 'size-11'
          )}
        >
          <AlertCircle className={compact ? 'size-4' : 'size-5'} />
        </div>
        <div className={cn('space-y-0.5', !compact && 'max-w-md')}>
          <p className={cn('font-semibold text-ink', compact ? 'text-xs sm:text-sm' : 'text-base')}>
            {title}
          </p>
          {description && <p className="text-xs text-ink-secondary">{description}</p>}
        </div>
      </div>
      {onRetry && (
        <Button
          type="button"
          size={compact ? 'xs' : 'sm'}
          variant="outline"
          onClick={onRetry}
          className="bg-surface text-ink min-h-10 sm:min-h-8 shrink-0"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          <span>{retryLabel}</span>
        </Button>
      )}
    </div>
  );
}
