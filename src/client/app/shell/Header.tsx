import { useLocation } from 'react-router';
import { Pause, Play, Plus, Search, Square, Timer, Volume2, VolumeX } from 'lucide-react';
import { findNavByPath } from '@/app/nav-config';
import { formatFocusClock, useFocusTimer } from '@/app/providers/FocusTimerProvider';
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

export function Header({ onOpenCommand, onOpenQuickCapture }: HeaderProps) {
  const location = useLocation();
  const activeNav = findNavByPath(location.pathname);
  const todayVn = useTodayVn();
  const cmdShortcut = getCmdShortcutLabel();
  const { session, togglePause, stopFocus, addMinutes, toggleMute } = useFocusTimer();
  const isHome = location.pathname === '/';
  const dateLabel = `${WEEKDAY_VN[dayOfWeekVn(todayVn)]}, ${todayVn.slice(8, 10)}/${todayVn.slice(5, 7)}`;

  return (
    <header className="sticky top-0 z-20 h-14 border-b border-border/85 bg-bg/88 backdrop-blur-sm">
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
          {!isHome && (
            <span className="hidden sm:inline-flex items-center font-mono text-xs tabular-nums text-ink-muted bg-surface-2 border border-border rounded-md px-2 py-0.5">
              {dateLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Active Focus Timer Mini-Pill */}
          {session.active && (
            <Popover>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    aria-label={`Đồng hồ tập trung ${formatFocusClock(session.remainingSec)}`}
                    className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-full border border-accent/45 bg-accent-soft text-accent-soft-fg text-xs font-medium cursor-pointer hover:border-accent transition-colors"
                  >
                    <Timer className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums font-semibold">
                      {formatFocusClock(session.remainingSec)}
                    </span>
                    <span className="hidden md:inline max-w-36 truncate text-ink-secondary">
                      · {session.label}
                    </span>
                  </button>
                }
              />
              <PopoverContent align="end" className="w-72 p-3.5 space-y-3">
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
          )}

          {/* Mobile Search (clean single top-right control — + is in bottom-right thumb zone) */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenCommand}
            aria-label={`Mở bảng lệnh nhanh (${cmdShortcut})`}
            className="md:hidden h-10 px-3 text-ink-secondary bg-surface"
          >
            <Search className="size-4" aria-hidden="true" />
            <span className="text-xs">Tìm</span>
          </Button>

          {/* Desktop Quick Capture: subtle outline pill so page primary CTA stays singular */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenQuickCapture}
            aria-label="Thêm nhanh"
            className="hidden md:inline-flex h-9 px-3 bg-surface hover:bg-surface-2 border-border-strong/70 text-ink"
          >
            <Plus className="size-4 text-accent" aria-hidden="true" />
            <span>Thêm nhanh</span>
            <kbd className="hidden lg:inline font-mono text-[10px] text-ink-muted bg-surface-2 border border-border rounded px-1 py-0.5 ml-1">
              N
            </kbd>
          </Button>
        </div>
      </div>
    </header>
  );
}
