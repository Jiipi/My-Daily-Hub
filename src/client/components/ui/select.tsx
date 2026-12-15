import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  selectSize?: 'sm' | 'default';
  wrapperClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, wrapperClassName, selectSize = 'default', children, ...props }, ref) => {
    return (
      <div className={cn('relative inline-flex w-full items-center', wrapperClassName)}>
        <select
          ref={ref}
          data-slot="select"
          className={cn(
            'w-full appearance-none rounded-xl border border-input bg-surface/85 backdrop-blur-sm text-ink shadow-[0_1px_2px_oklch(0_0_0/0.03)] transition-all duration-120 outline-none cursor-pointer',
            'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40',
            'disabled:pointer-events-none disabled:opacity-50',
            'dark:bg-surface-2/65 dark:border-white/12',
            selectSize === 'sm'
              ? 'min-h-10 sm:min-h-8 pl-2.5 pr-8 text-base sm:text-xs font-medium'
              : 'min-h-11 sm:min-h-9 pl-3 pr-9 text-base sm:text-sm',
            className
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 size-4 text-ink-muted"
        />
      </div>
    );
  }
);
Select.displayName = 'Select';
