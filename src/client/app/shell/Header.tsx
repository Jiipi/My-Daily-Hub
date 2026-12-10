import { useLocation } from 'react-router';
import { Moon, Plus, Search, Sun } from 'lucide-react';
import { findNavByPath } from '@/app/nav-config';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Button } from '@/components/ui/button';
import { getCmdShortcutLabel } from '@/lib/platform';
import { useTodayVn } from '@/lib/use-today-vn';
import { dayOfWeekVn } from '../../../shared/roadmap/logic';

const WEEKDAY_VN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

interface HeaderProps {
  onOpenCommand: () => void;
  onOpenQuickCapture: () => void;
}

export function Header({ onOpenCommand, onOpenQuickCapture }: HeaderProps) {
  const location = useLocation();
  const { resolvedTheme, toggleTheme } = useTheme();
  const activeNav = findNavByPath(location.pathname);
  const todayVn = useTodayVn();
  const cmdShortcut = getCmdShortcutLabel();
  const dateLabel = `${WEEKDAY_VN[dayOfWeekVn(todayVn)]}, ${todayVn.slice(8, 10)}/${todayVn.slice(5, 7)}`;

  return (
    <header className="sticky top-0 z-20 h-14 border-b border-border bg-bg/92 backdrop-blur-sm">
      <div className="h-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 md:hidden shrink-0">
            <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
            <span className="font-display text-base font-semibold tracking-tight text-ink">
              Nhịp
            </span>
            <span className="text-border-strong">/</span>
          </div>
          <span className="text-sm font-semibold text-ink truncate">{activeNav.label}</span>
          <span className="hidden sm:inline-flex items-center font-mono text-xs tabular-nums text-ink-muted bg-surface-2 border border-border rounded-md px-2 py-0.5">
            {dateLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenCommand}
            aria-label={`Mở bảng lệnh nhanh (${cmdShortcut})`}
            className="h-9 px-2.5 text-ink-secondary"
          >
            <Search className="size-4" />
            <span className="hidden sm:inline text-xs">Tìm nhanh</span>
            <kbd className="hidden md:inline font-mono text-[10px] text-ink-muted bg-surface-2 border border-border rounded px-1.5 py-0.5 ml-1">
              {cmdShortcut}
            </kbd>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={onOpenQuickCapture}
            className="hidden sm:inline-flex h-9 px-3"
          >
            <Plus className="size-4" />
            <span>Thêm nhanh</span>
            <kbd className="hidden lg:inline font-mono text-[10px] opacity-80 ml-1">N</kbd>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            className="md:hidden size-9"
          >
            {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </div>
      </div>
    </header>
  );
}
