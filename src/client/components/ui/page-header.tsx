import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: LucideIcon | null;
  badge?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

/**
 * Unboxed Commercial Workspace Header (Linear / GitHub / Vercel architecture).
 * Không đóng khung hộp nặng nề: tiêu đề sắc gọn đứng trực tiếp trên nền canvas,
 * cụm hành động chính nằm bên phải, và thanh công cụ con (tabs/filter) nối liền bằng đường kẻ mảnh.
 */
export function PageHeader({
  title,
  description,
  badge,
  meta,
  actions,
  children,
  className
}: PageHeaderProps) {
  return (
    <header
      data-slot="page-header"
      className={cn('pb-3.5 border-b border-border space-y-3', className)}
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[22px] sm:text-[28px] font-normal tracking-[-0.02em] text-ink leading-[1.2]">
              {title}
            </h1>
            {badge}
          </div>
          {(description || meta) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] text-ink-muted">
              {description && <span className="line-clamp-1 max-w-[68ch]">{description}</span>}
              {meta}
            </div>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full sm:shrink-0 [&>*]:max-w-full">
            {actions}
          </div>
        )}
      </div>

      {children && <div>{children}</div>}
    </header>
  );
}
