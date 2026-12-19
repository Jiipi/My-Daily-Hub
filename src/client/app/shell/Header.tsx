import { startTransition } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  Bookmark,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  Sun,
  Timer,
  Volume2,
  VolumeX
} from 'lucide-react';
import { findNavByPath, NAV_GROUPS } from '@/app/nav-config';
import { formatFocusClock, useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { isNhipAndroidApp, minimizeToFloatingBubble } from '@/lib/android-bridge';
import { cn } from '@/lib/cn';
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
  const navigate = useNavigate();
  const activeNav = findNavByPath(location.pathname);
  const isSavedActive = location.pathname.startsWith('/saved');
  const activeGroup = NAV_GROUPS.find((g) => g.id === activeNav.group);
  const todayVn = useTodayVn();
  const cmdShortcut = getCmdShortcutLabel();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { session, startFocus, togglePause, stopFocus, addMinutes, toggleMute, setZenOpen } =
    useFocusTimer();
  const dateLabel = `${WEEKDAY_VN[dayOfWeekVn(todayVn)]}, ${todayVn.slice(8, 10)}/${todayVn.slice(5, 7)}`;

  return (
    <header className="sticky top-0 z-20 h-12 w-full border-b border-border bg-bg/96">
      <div className="h-full w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        {/* Left: Mobile brand + section / Desktop Linear-style breadcrumb + VN date */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-2 md:hidden min-w-0">
            <span
              aria-hidden="true"
              className="size-6 rounded-md bg-accent text-accent-fg inline-flex items-center justify-center text-xs font-bold shrink-0"
            >
              N
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink shrink-0">
              Nhịp
            </span>
            <span className="text-border-strong shrink-0">/</span>
            <span className="text-xs font-medium text-ink-secondary truncate">
              {activeNav.shortLabel}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-1.5 min-w-0 text-[13px]">
            <span className="text-ink-muted truncate">
              {activeGroup?.label ?? 'Không gian'}
            </span>
            <span aria-hidden="true" className="text-ink-muted/45">
              /
            </span>
            <span className="font-medium text-ink truncate">{activeNav.shortLabel}</span>
            <span aria-hidden="true" className="hidden lg:inline text-ink-muted/35 mx-1">
              ·
            </span>
            <span className="hidden lg:inline font-mono text-xs tabular-nums text-ink-muted shrink-0">
              {dateLabel}
            </span>
          </div>
        </div>

        {/* Right: Compact Command Trigger + Utility Cluster */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCommand}
            aria-label={`Mở bảng lệnh nhanh (${cmdShortcut})`}
            className="hidden md:inline-flex w-52 lg:w-64 h-7.5 items-center justify-between gap-2 rounded-md border border-border bg-surface-2/65 dark:bg-white/[0.04] [@media(hover:hover)]:hover:bg-surface-2 [@media(hover:hover)]:hover:border-border-strong px-2.5 text-xs text-ink-muted [@media(hover:hover)]:hover:text-ink transition-colors cursor-pointer mr-1"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Search className="size-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              <span className="truncate">Đi tới trang, tìm kiếm…</span>
            </span>
            <kbd className="font-mono text-xs px-1.5 py-px rounded-[4px] bg-surface dark:bg-white/[0.06] border border-border text-ink-muted shrink-0">
              {cmdShortcut}
            </kbd>
          </button>
          {session.active ? (
            <Popover>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    aria-label={`Đồng hồ tập trung ${formatFocusClock(session.remainingSec)}`}
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-accent/40 bg-accent-soft text-accent-soft-fg text-xs font-medium cursor-pointer hover:border-accent transition-colors"
                  >
                    <span
                      aria-hidden="true"
                      className={`size-1.5 rounded-full bg-accent shrink-0 ${session.running ? 'animate-pulse' : 'opacity-50'}`}
                    />
                    <Timer className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums font-semibold">
                      {formatFocusClock(session.remainingSec)}
                    </span>
                    <span className="hidden xl:inline max-w-28 truncate text-ink-secondary">
                      · {session.label}
                    </span>
                  </button>
                }
              />
              <PopoverContent align="end" className="w-72 p-4 space-y-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                    {session.running ? 'Đang tập trung' : 'Đang tạm dừng'}
                  </p>
                  <p className="text-sm font-semibold text-ink line-clamp-2">{session.label}</p>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="font-display text-3xl font-normal tabular-nums text-ink">
                    {formatFocusClock(session.remainingSec)}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button type="button" size="xs" variant="outline" onClick={() => addMinutes(5)}>
                      +5p
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      onClick={toggleMute}
                      aria-label={session.muted ? 'Bật chuông báo' : 'Tắt chuông báo'}
                    >
                      {session.muted ? (
                        <VolumeX className="size-3.5" />
                      ) : (
                        <Volume2 className="size-3.5" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button type="button" size="sm" onClick={togglePause} className="flex-1 min-h-9">
                    {session.running ? (
                      <>
                        <Pause className="size-3.5" aria-hidden="true" />
                        <span>Tạm dừng</span>
                      </>
                    ) : (
                      <>
                        <Play className="size-3.5" aria-hidden="true" />
                        <span>Tiếp tục</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={stopFocus}
                    className="min-h-9 text-status-danger-fg"
                  >
                    <Square className="size-3.5" aria-hidden="true" />
                    <span>Kết thúc</span>
                  </Button>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setZenOpen(true)}
                  className="w-full min-h-9"
                >
                  <Maximize2 className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Mở không gian Zen</span>
                </Button>
              </PopoverContent>
            </Popover>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => startFocus({ label: 'Tập trung sâu 25 phút', minutes: 25 })}
              aria-label="Bắt đầu đồng hồ tập trung 25 phút"
              title="Bắt đầu tập trung 25 phút"
              className="hidden lg:inline-flex h-8 px-2.5 text-xs text-ink-secondary hover:text-ink"
            >
              <Timer className="size-3.5 text-accent" aria-hidden="true" />
              <span>25p</span>
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={toggleTheme}
            aria-label={
              resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
            }
            className="hidden md:inline-flex text-ink-secondary"
          >
            {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>

          {isNhipAndroidApp() && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={minimizeToFloatingBubble}
              aria-label="Thu nhỏ Nhịp ra bong bóng nổi"
              title="Thu nhỏ ra bong bóng nổi"
              className="h-9 md:h-8 px-2.5 text-ink-secondary hover:text-ink"
            >
              <Minimize2 className="size-3.5 text-accent" aria-hidden="true" />
              <span className="text-xs font-medium">Thu nhỏ</span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => startTransition(() => navigate('/saved'))}
            aria-label="Mở mục Đã lưu"
            aria-current={isSavedActive ? 'page' : undefined}
            className={cn(
              'md:hidden h-9 px-2.5',
              isSavedActive
                ? 'bg-accent-soft text-accent-soft-fg border-accent/40'
                : 'text-ink-secondary hover:text-ink'
            )}
          >
            <Bookmark className="size-4" aria-hidden="true" />
            <span className="text-xs font-medium">Đã lưu</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenCommand}
            aria-label={`Mở bảng lệnh nhanh (${cmdShortcut})`}
            className="md:hidden h-9 px-2.5 text-ink-secondary"
          >
            <Search className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only sm:text-xs sm:font-medium">Tìm</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenQuickCapture}
            aria-label="Thêm nhanh"
            className="hidden md:inline-flex h-8 pl-2 pr-2.5 text-xs border-border-strong/75 text-ink hover:border-accent/50"
          >
            <Plus className="size-3.5 text-accent stroke-[2.25]" aria-hidden="true" />
            <span className="font-medium">Thêm nhanh</span>
            <kbd className="hidden lg:inline font-mono text-xs text-ink-muted bg-surface-2 border border-border rounded-sm px-1.5 py-0.5 ml-0.5">
              N
            </kbd>
          </Button>
        </div>
      </div>
    </header>
  );
}
