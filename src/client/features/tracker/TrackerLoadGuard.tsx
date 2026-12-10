import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface TrackerLoadGuardProps {
  isError: boolean;
  error?: unknown;
  isFetching?: boolean;
  onRetry: () => void;
}

export function TrackerLoadGuard({
  isError,
  error,
  isFetching = false,
  onRetry
}: TrackerLoadGuardProps) {
  if (!isError) return null;

  const message =
    error instanceof Error
      ? error.message
      : 'Không thể kết nối tới máy chủ SQLite để tải dữ liệu Lộ trình.';

  return (
    <div
      role="alert"
      data-testid="tracker-load-error-banner"
      className="rounded-[var(--radius-lg)] border border-status-danger/40 bg-status-danger-soft text-status-danger-fg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-xs space-y-0.5 min-w-0">
          <p className="font-semibold">
            Chưa tải được dữ liệu Lộ trình — Đã khóa chỉnh sửa để bảo vệ dữ liệu cũ
          </p>
          <p className="break-words">{message}</p>
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={isFetching}
        onClick={onRetry}
        className="shrink-0 bg-surface text-ink border-border"
      >
        <RefreshCw className="size-3.5" aria-hidden="true" />
        <span>{isFetching ? 'Đang tải lại…' : 'Thử tải lại'}</span>
      </Button>
    </div>
  );
}
