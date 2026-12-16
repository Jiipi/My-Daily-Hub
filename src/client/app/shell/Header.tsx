import { useLocation } from 'react-router';
import {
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
import { findNavByPath } from '@/app/nav-config';
import { formatFocusClock, useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getCmdShortcutLabel } from '@/lib/platform';
import { useTodayVn } from '@/lib/use-today-vn';
import { dayOfWeekVn } from '../../../shared/roadmap/logic';

const WEEKDAY_VN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

interface HeaderProps {
  onOpenCommand: () => void;
  onOpenQuickCapture: () => void;
}

function getContextualCaptureLabel(pathname: string): string {
  if (pathname.startsWith('/calendar')) return 'Sự kiện';
  if (pathname.startsWith('/wealth')) return 'Chờ mua';
  if (pathname.startsWith('/saved')) return 'Lưu link';
  if (pathname.startsWith('/tasks')) return 'Thêm việc';
  if (pathname.startsWith('/socials')) return 'Thêm nhanh';
  return 'Thêm nhanh';
}

export function Header({ onOpenCommand, onOpenQuickCapture }: HeaderProps) {
  const location = useLocation();
  const activeNav = findNavByPath(location.pathname);
  const ActiveIcon = activeNav.icon;
  const todayVn = useTodayVn();
  const cmdShortcut = getCmdShortcutLabel();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { session, startFocus, togglePause, stopFocus, addMinutes, toggleMute } = useFocusTimer();
  const isHome = location.pathname === '/';
  const dateLabel = `${WEEKDAY_VN[dayOfWeekVn(todayVn)]}, ${todayVn.slice(8, 10)}/${todayVn.slice(5, 7)}`;
  const captureLabel = getContextualCaptureLabel(location.pathname);

  return (
    <header className="sticky top-2.5 sm:top-3 z-20 mx-3 sm:mx-6 mt-2.5 sm:mt-3 h-14 rounded-[20px] glass-panel transition-all">
      <div className="h-full px-3 sm:px-4 flex items-center justify-between gap-2.5">
        {/* Left: Active workspace badge */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 md:hidden shrink-0">
            <span
              aria-hidden="true"
              className="size-7 rounded-xl bg-gradient-to-br from-accent to-accent-hover text-accent-fg shadow-[0_4px_12px_-3px_var(--accent)] inline-flex items-center justify-center font-display text-xs font-bold"
            >
              N
            </span>
            <span className="font-display text-base font-semibold tracking-tight text-ink">
              Nhịp
            </span>
            <span className="text-border-strong">/</span>
          </div>

          <span
            aria-hidden="true"
            className="hidden md:inline-flex size-8 rounded-xl bg-accent-soft/90 text-accent-soft-fg ring-1 ring-accent/20 items-center justify-center shrink-0"
          >
            <ActiveIcon className="size-4" />
          </span>

          <div className="min-w-0 flex items-center gap-2">
            <span className="text-sm font-semibold text-ink truncate">{activeNav.label}</span>
            {!isHome && (
              <span className="hidden xl:inline-flex items-center font-mono text-[11px] tabular-nums text-ink-secondary bg-surface-2/85 border border-border/80 rounded-lg px-2 py-0.5 shrink-0">
                {dateLabel}
              </span>
            )}
          </div>
        </div>

        {/* Center: Raycast-style Command Search Pill (Desktop & Tablet) */}
        <button
          type="button"
          onClick={onOpenCommand}
          aria-label={`Mở bảng lệnh nhanh (${cmdShortcut})`}
          className="hidden md:flex flex-1 max-w-sm lg:max-w-md h-9 mx-2 items-center justify-between gap-2 rounded-xl border border-border/85 bg-bg/65 dark:bg-surface-2/55 hover:bg-surface hover:border-border-strong px-3 text-xs text-ink-muted hover:text-ink transition-all cursor-pointer shadow-[inset_0_1px_2px_oklch(0_0_0/0.03)]"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Search className="size-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            <span className="truncate">Đi tới trang, tìm việc, phim, link…</span>
          </span>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-md bg-surface/90 border border-border/90 text-ink-secondary shrink-0">
            {cmdShortcut}
          </kbd>
        </button>

        {/* Right: Quick Action Cluster */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Active Focus Timer Pill OR 1-click Idle Focus Trigger */}
          {session.active ? (
            <Popover>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    aria-label={`Đồng hồ tập trung ${formatFocusClock(session.remainingSec)}`}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-accent/45 bg-accent-soft text-accent-soft-fg text-xs font-medium cursor-pointer hover:border-accent shadow-xs transition-all"
                  >
                    <span
                      aria-hidden="true"
                      className={`size-2 rounded-full bg-accent shrink-0 ${session.running ? 'animate-pulse' : 'opacity-50'}`}
                    />
                    <Timer className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums font-semibold">
                      {formatFocusClock(session.remainingSec)}
                    </span>
                    <span className="hidden xl:inline max-w-32 truncate text-ink-secondary">
                      · {session.label}
                    </span>
                  </button>
                }
              />
              <PopoverContent align="end" className="w-72 p-4 space-y-3">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-accent font-semibold">
                    {session.running ? 'Đang tập trung' : 'Đang tạm dừng'}
                  </p>
                  <p className="text-sm font-semibold text-ink line-clamp-2">{session.label}</p>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="font-display text-3xl font-semibold tabular-nums text-ink">
                    {formatFocusClock(session.remainingSec)}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => addMinutes(5)}
                    >
                      +5p
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      onClick={toggleMute}
                      aria-label={session.muted ? 'Bật chuông báo' : 'Tắt chuông báo'}
                    >
                      {session.muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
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
              className="hidden lg:inline-flex h-9 px-2.5 text-xs text-ink-secondary hover:text-ink rounded-xl"
            >
              <Timer className="size-4 text-accent" aria-hidden="true" />
              <span>25p</span>
            </Button>
          )}

          {/* Tablet quick theme toggle */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            className="hidden md:inline-flex lg:hidden size-9 rounded-xl text-ink-secondary"
          >
            {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>

          {/* Mobile Search Pill (clean single top-right button — + FAB is in bottom thumb-zone) */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenCommand}
            aria-label={`Mở bảng lệnh nhanh (${cmdShortcut})`}
            className="md:hidden h-10 px-3 text-ink-secondary rounded-xl"
          >
            <Search className="size-4" aria-hidden="true" />
            <span className="text-xs font-medium">Tìm</span>
          </Button>

          {/* Desktop Quick Capture Pill (subtle outline so page CTA keeps singular solid focus) */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenQuickCapture}
            aria-label="Thêm nhanh"
            className="hidden md:inline-flex h-9 pl-2 pr-2.5 rounded-xl border-border-strong/75 text-ink hover:border-accent/55"
          >
            <span
              aria-hidden="true"
              className="size-5 rounded-lg bg-accent-soft text-accent-soft-fg inline-flex items-center justify-center"
            >
              <Plus className="size-3.5 stroke-[2.25]" />
            </span>
            <span className="font-medium">{captureLabel}</span>
            <kbd className="hidden lg:inline font-mono text-[10px] text-ink-muted bg-surface-2/90 border border-border rounded-md px-1.5 py-0.5 ml-0.5">
              N
            </kbd>
          </Button>
        </div>
      </div>
    </header>
  );
}
