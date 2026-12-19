import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import NumberFlow from '@number-flow/react';
import {
  Archive,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { usePreferences } from '@/features/preferences/queries';
import { addDaysVn, isoToDateVn } from '../../../shared/date-vn';
import { dayOfWeekVn, formatVnShortDate } from '../../../shared/roadmap/logic';
import { WD_FULL, WD_SHORT } from '../../../shared/roadmap/plan';
import type { Habit } from '../../../shared/types';
import { getHabitColorMeta } from './colors';
import { ActivityChart13Weeks } from './ActivityChart13Weeks';
import { HabitDialog } from './HabitDialog';
import {
  useDeleteHabit,
  useHabitLogs,
  useHabits,
  useUpdateHabit,
  useUpsertHabitLog
} from './queries';

function buildCalendarWeekDays(anchorDateVn: string, weekStartsOn: 0 | 1): string[] {
  const dow = dayOfWeekVn(anchorDateVn); // 0=Sun..6=Sat
  const diff = weekStartsOn === 1 ? (dow === 0 ? -6 : 1 - dow) : -dow;
  const start = addDaysVn(anchorDateVn, diff);
  return Array.from({ length: 7 }, (_, i) => addDaysVn(start, i));
}

export function HabitsPage() {
  const navigate = useNavigate();
  const todayVn = useTodayVn();
  const { preferences } = usePreferences();

  const [calWeekAnchor, setCalWeekAnchor] = useState<string>(todayVn);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [armedHardDeleteId, setArmedHardDeleteId] = useState<string | null>(null);
  const hardDeleteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hardDeleteTimerRef.current !== null) {
        window.clearTimeout(hardDeleteTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      setEditingHabit(null);
      setDialogOpen(true);
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
  }, []);

  const habitsQuery = useHabits(true);
  const updateHabit = useUpdateHabit();
  const deleteHabit = useDeleteHabit();
  const upsertHabitLog = useUpsertHabitLog();

  const activeHabits = useMemo(
    () =>
      habitsQuery.habits
        .filter((h) => !h.archivedAt)
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)),
    [habitsQuery.habits]
  );

  const archivedHabits = useMemo(
    () => habitsQuery.habits.filter((h) => Boolean(h.archivedAt)),
    [habitsQuery.habits]
  );

  const weekDates = useMemo(
    () => buildCalendarWeekDays(calWeekAnchor, preferences.weekStartsOn),
    [calWeekAnchor, preferences.weekStartsOn]
  );

  const isCurrentWeek = weekDates.includes(todayVn);

  const logsRange = useMemo(() => {
    const start = weekDates[0] ?? todayVn;
    const end = weekDates[6] ?? todayVn;
    const currentWeekStart = buildCalendarWeekDays(todayVn, preferences.weekStartsOn)[0] ?? todayVn;
    const thirteenWeeksAgo = addDaysVn(currentWeekStart, -12 * 7);
    const from = start < thirteenWeeksAgo ? start : thirteenWeeksAgo;
    const to = end > todayVn ? end : todayVn;
    return { from, to };
  }, [weekDates, todayVn, preferences.weekStartsOn]);

  const logsQuery = useHabitLogs(logsRange.from, logsRange.to);

  const habitLogValueMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of logsQuery.logs) {
      if (log.value > 0) {
        map.set(`${log.habitId}:${log.dateVn}`, log.value);
      }
    }
    return map;
  }, [logsQuery.logs]);

  const isHabitDoneOnDate = (habit: Habit, dateVn: string): boolean => {
    const needed = Math.max(1, habit.dailyTarget ?? 1);
    return (habitLogValueMap.get(`${habit.id}:${dateVn}`) ?? 0) >= needed;
  };

  const todayHabitsDoneCount = useMemo(
    () => activeHabits.filter((h) => isHabitDoneOnDate(h, todayVn)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeHabits, habitLogValueMap, todayVn]
  );

  const weeklyTargetsMetCount = useMemo(
    () =>
      activeHabits.filter((h) => {
        const done = weekDates.filter((d) => isHabitDoneOnDate(h, d)).length;
        return done >= h.targetPerWeek;
      }).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeHabits, weekDates, habitLogValueMap]
  );

  const handleMoveHabit = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= activeHabits.length) return;
    const current = activeHabits[index];
    const neighbor = activeHabits[targetIdx];

    if (direction === -1) {
      if (targetIdx === 0) {
        updateHabit.mutate({ id: current.id, payload: { sortOrder: neighbor.sortOrder - 100 } });
        return;
      }
      const beforeNeighbor = activeHabits[targetIdx - 1];
      if (neighbor.sortOrder - beforeNeighbor.sortOrder >= 2) {
        const mid = Math.floor((beforeNeighbor.sortOrder + neighbor.sortOrder) / 2);
        updateHabit.mutate({ id: current.id, payload: { sortOrder: mid } });
        return;
      }
    } else {
      if (targetIdx === activeHabits.length - 1) {
        updateHabit.mutate({ id: current.id, payload: { sortOrder: neighbor.sortOrder + 100 } });
        return;
      }
      const afterNeighbor = activeHabits[targetIdx + 1];
      if (afterNeighbor.sortOrder - neighbor.sortOrder >= 2) {
        const mid = Math.floor((neighbor.sortOrder + afterNeighbor.sortOrder) / 2);
        updateHabit.mutate({ id: current.id, payload: { sortOrder: mid } });
        return;
      }
    }

    const currentOrder = current.sortOrder;
    const neighborOrder =
      neighbor.sortOrder === currentOrder ? currentOrder + direction * 10 : neighbor.sortOrder;
    updateHabit.mutate({ id: current.id, payload: { sortOrder: neighborOrder } });
    updateHabit.mutate({ id: neighbor.id, payload: { sortOrder: currentOrder } });
  };

  const handleRestoreHabit = (habit: Habit) => {
    updateHabit.mutate({ id: habit.id, payload: { archivedAt: null } });
  };

  const handleHardDeleteClick = (habit: Habit) => {
    if (armedHardDeleteId === habit.id) {
      if (hardDeleteTimerRef.current !== null) {
        window.clearTimeout(hardDeleteTimerRef.current);
        hardDeleteTimerRef.current = null;
      }
      setArmedHardDeleteId(null);
      deleteHabit.mutate({ id: habit.id, hard: true });
      return;
    }
    if (hardDeleteTimerRef.current !== null) {
      window.clearTimeout(hardDeleteTimerRef.current);
    }
    setArmedHardDeleteId(habit.id);
    hardDeleteTimerRef.current = window.setTimeout(() => {
      setArmedHardDeleteId(null);
      hardDeleteTimerRef.current = null;
    }, 3000);
  };

  const openCreateDialog = () => {
    setEditingHabit(null);
    setDialogOpen(true);
  };

  const openEditDialog = (habit: Habit) => {
    setEditingHabit(habit);
    setDialogOpen(true);
  };

  const handleToggleHabitDay = (habit: Habit, dateVn: string) => {
    const dailyTarget = Math.max(1, habit.dailyTarget ?? 1);
    const currentVal = habitLogValueMap.get(`${habit.id}:${dateVn}`) ?? 0;
    const nextValue =
      dailyTarget <= 1 ? (currentVal > 0 ? 0 : 1) : currentVal >= dailyTarget ? 0 : currentVal + 1;
    upsertHabitLog.mutate({
      habitId: habit.id,
      dateVn,
      value: nextValue
    });
  };

  const streakDays = habitsQuery.activityStreakDays;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Thói quen"
        description="Duy trì nhịp cá nhân mỗi ngày theo tuần lịch tự nhiên."
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-accent-soft/75 text-accent-soft-fg px-2.5 py-1.5 shrink-0 font-mono text-xs font-semibold tabular-nums">
              <Flame className="size-3.5 text-accent" aria-hidden="true" />
              <NumberFlow value={streakDays} locales="vi-VN" />
              <span>ngày liên tiếp</span>
            </div>
            <Button onClick={openCreateDialog} size="sm">
              <Plus className="size-4" aria-hidden="true" />
              <span>Thói quen mới</span>
            </Button>
          </div>
        }
      >
        {/* Thanh điều hướng tuần lịch tự nhiên + tóm tắt nhanh tích hợp vào PageHeader */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Tuần trước"
                onClick={() => setCalWeekAnchor((d) => addDaysVn(d, -7))}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-xs font-medium"
                onClick={() => setCalWeekAnchor(todayVn)}
              >
                Tuần này
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Tuần sau"
                onClick={() => setCalWeekAnchor((d) => addDaysVn(d, 7))}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>

            <span className="font-mono text-xs tabular-nums text-ink-secondary">
              {formatVnShortDate(weekDates[0])} – {formatVnShortDate(weekDates[6])}
            </span>

            {isCurrentWeek && (
              <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                Tuần hiện tại
              </Badge>
            )}
          </div>

          {activeHabits.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-ink-secondary">
              <span
                className={cn(
                  'inline-flex items-center rounded-md px-2 py-0.5 font-medium border',
                  todayHabitsDoneCount === activeHabits.length
                    ? 'bg-status-success-soft text-status-success-fg border-status-success/35'
                    : 'bg-surface-2 text-ink-secondary border-border'
                )}
              >
                Hôm nay: {todayHabitsDoneCount}/{activeHabits.length}
              </span>
              <span className="inline-flex items-center rounded-md px-2 py-0.5 font-medium border border-border bg-surface text-ink-secondary">
                Đạt mục tiêu tuần: {weeklyTargetsMetCount}/{activeHabits.length}
              </span>
            </div>
          )}
        </div>
      </PageHeader>

      {logsQuery.isError && (
        <ErrorState
          compact
          title="Không tải được nhật ký tick thói quen"
          onRetry={() => void logsQuery.refetch()}
        />
      )}

      {/* Bảng ma trận 7 ngày — trung tâm của trang Thói quen */}
      {habitsQuery.isLoading ? (
        <Card>
          <CardContent className="py-5 space-y-3">
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </CardContent>
        </Card>
      ) : habitsQuery.isError ? (
        <ErrorState
          title="Không tải được danh sách thói quen"
          onRetry={() => void habitsQuery.refetch()}
        />
      ) : activeHabits.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="size-5" />}
          title="Chưa có thói quen cá nhân nào"
          description="Thêm 2–3 thói quen nhỏ hằng ngày như đọc sách, uống nước, đi bộ hoặc giãn cơ để xây chuỗi đều đặn."
          action={
            <Button onClick={openCreateDialog} className="min-h-10">
              <Plus className="size-4" aria-hidden="true" />
              <span>Thêm thói quen đầu tiên</span>
            </Button>
          }
        />
      ) : (
        <Card className="min-w-0">
          <CardContent className="pt-4 pb-2 px-3 sm:px-4">
            {/* Desktop column header */}
            <div
              aria-hidden="true"
              className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_336px_124px_96px] items-center gap-3 pb-2.5 border-b border-border text-xs font-mono text-ink-muted"
            >
              <span>Thói quen</span>
              <div className="grid grid-cols-7 gap-1 text-center">
                {weekDates.map((d) => {
                  const dow = dayOfWeekVn(d);
                  const isToday = d === todayVn;
                  const isFuture = d > todayVn;
                  return (
                    <div
                      key={d}
                      className={cn(
                        'flex flex-col items-center rounded-md py-1 leading-tight',
                        isToday && 'bg-accent-soft/45 text-accent font-semibold',
                        isFuture && 'opacity-50'
                      )}
                    >
                      <span>{WD_SHORT[dow]}</span>
                      <span className="text-xs tabular-nums">{d.slice(8, 10)}</span>
                    </div>
                  );
                })}
              </div>
              <span className="text-right">Tuần · Chuỗi</span>
              <span />
            </div>

            <div className="divide-y divide-border">
              {activeHabits.map((habit, habitIdx) => {
                const colorMeta = getHabitColorMeta(habit.color);
                const dailyTarget = Math.max(1, habit.dailyTarget ?? 1);
                const doneInWeek = weekDates.filter((d) => isHabitDoneOnDate(habit, d)).length;
                const habitStreak = habitsQuery.habitStreaks[habit.id] ?? 0;
                const streakUnitShort = habit.targetPerWeek < 7 ? 'tuần' : 'ng';
                const streakUnitFull = habit.targetPerWeek < 7 ? 'tuần liên tiếp' : 'ngày liên tiếp';
                const metTarget = doneInWeek >= habit.targetPerWeek;
                const isFirst = habitIdx === 0;
                const isLast = habitIdx === activeHabits.length - 1;

                return (
                  <div
                    key={habit.id}
                    className="py-3.5 first:pt-2 lg:first:pt-3.5 flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_336px_124px_96px] lg:items-center lg:gap-3 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="size-3 rounded-full shrink-0"
                          style={{ backgroundColor: colorMeta.dotVar }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-sm font-medium text-ink truncate">{habit.name}</p>
                            {dailyTarget > 1 && (
                              <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs tabular-nums text-ink-muted">
                                {dailyTarget}
                                {habit.unitLabel ? ` ${habit.unitLabel}` : ''}/ngày
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-ink-muted font-mono tabular-nums lg:hidden">
                            Mục tiêu {habit.targetPerWeek}/tuần
                          </p>
                        </div>
                      </div>

                      {/* Mobile meta + actions */}
                      <div className="flex items-center gap-1.5 shrink-0 lg:hidden">
                        <span
                          className={cn(
                            'font-mono text-xs tabular-nums font-semibold px-2 py-0.5 rounded-full',
                            metTarget
                              ? 'bg-status-success-soft text-status-success-fg'
                              : 'bg-surface-2 text-ink-secondary'
                          )}
                        >
                          {doneInWeek}/{habit.targetPerWeek}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-ink-secondary"
                          aria-label={`Chuỗi ${habitStreak} ${streakUnitFull}`}
                        >
                          <Flame className="size-3.5 text-accent" aria-hidden="true" />
                          <NumberFlow value={habitStreak} locales="vi-VN" />
                          <span className="text-xs text-ink-muted">{streakUnitShort}</span>
                        </span>
                        {activeHabits.length > 1 && (
                          <div className="inline-flex items-center">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={isFirst || updateHabit.isPending}
                              onClick={() => handleMoveHabit(habitIdx, -1)}
                              aria-label={`Đưa thói quen ${habit.name} lên`}
                              className="min-h-9 min-w-8 text-ink-muted hover:text-ink"
                            >
                              <ChevronUp className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={isLast || updateHabit.isPending}
                              onClick={() => handleMoveHabit(habitIdx, 1)}
                              aria-label={`Đưa thói quen ${habit.name} xuống`}
                              className="min-h-9 min-w-8 text-ink-muted hover:text-ink"
                            >
                              <ChevronDown className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditDialog(habit)}
                          aria-label={`Chỉnh sửa thói quen ${habit.name}`}
                          className="min-h-10 min-w-10 text-ink-muted hover:text-ink"
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {/* 7-day interactive checkboxes */}
                    <div
                      role="group"
                      aria-label={`Lịch 7 ngày của ${habit.name}`}
                      className="grid grid-cols-7 gap-1 min-w-0"
                    >
                      {weekDates.map((dateKey) => {
                        const dow = dayOfWeekVn(dateKey);
                        const dayVal = habitLogValueMap.get(`${habit.id}:${dateKey}`) ?? 0;
                        const isDone = dayVal >= dailyTarget;
                        const isPartial = dailyTarget > 1 && dayVal > 0 && dayVal < dailyTarget;
                        const isToday = dateKey === todayVn;
                        const isFuture = dateKey > todayVn;

                        return (
                          <div
                            key={dateKey}
                            className={cn(
                              'flex flex-col items-center gap-1 rounded-lg py-0.5 min-w-0',
                              isToday && 'bg-accent-soft/25'
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                'lg:hidden text-xs font-mono tabular-nums',
                                isToday
                                  ? 'text-accent font-semibold'
                                  : isFuture
                                    ? 'text-ink-muted opacity-50'
                                    : 'text-ink-muted'
                              )}
                            >
                              {WD_SHORT[dow]}
                            </span>
                            <button
                              type="button"
                              role="checkbox"
                              disabled={isFuture}
                              aria-checked={isDone}
                              aria-label={`${habit.name} · ${WD_FULL[dow]} ${formatVnShortDate(dateKey)}: ${
                                dailyTarget > 1
                                  ? `${dayVal}/${dailyTarget}${habit.unitLabel ? ` ${habit.unitLabel}` : ''}`
                                  : isDone
                                    ? 'Đã hoàn thành'
                                    : isFuture
                                      ? 'Ngày chưa tới'
                                      : 'Chưa làm'
                              }`}
                              onClick={() => handleToggleHabitDay(habit, dateKey)}
                              className="flex items-center justify-center w-full min-h-11 lg:min-h-10 rounded-lg cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-accent"
                            >
                              <span
                                className={cn(
                                  'flex size-9 items-center justify-center rounded-lg border transition-colors duration-120 font-mono text-xs font-semibold tabular-nums',
                                  isDone
                                    ? cn(
                                        colorMeta.bgClass,
                                        colorMeta.fgClass,
                                        colorMeta.borderClass
                                      )
                                    : isPartial
                                      ? 'border-accent/55 bg-accent-soft/55 text-accent-soft-fg'
                                      : isFuture
                                        ? 'border-dashed border-border bg-bg/50 text-transparent opacity-50'
                                        : 'border-border bg-bg text-transparent hover:border-border-strong hover:bg-surface-2',
                                  isToday && !isDone && !isPartial && 'border-accent/65'
                                )}
                              >
                                {isPartial ? (
                                  <span>
                                    {dayVal}/{dailyTarget}
                                  </span>
                                ) : (
                                  <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
                                )}
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop progress & streak */}
                    <div className="hidden lg:flex items-center justify-end gap-2.5 shrink-0">
                      <span
                        className={cn(
                          'font-mono text-xs tabular-nums font-semibold px-2 py-0.5 rounded-full',
                          metTarget
                            ? 'bg-status-success-soft text-status-success-fg'
                            : 'bg-surface-2 text-ink-secondary'
                        )}
                      >
                        {doneInWeek}/{habit.targetPerWeek}
                      </span>
                      <span
                        className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-ink min-w-[54px] justify-end"
                        title={`Chuỗi ${habitStreak} ${streakUnitFull}`}
                      >
                        <Flame className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                        <NumberFlow value={habitStreak} locales="vi-VN" />
                        <span className="text-ink-muted">{streakUnitShort}</span>
                      </span>
                    </div>

                    {/* Desktop reorder + edit */}
                    <div className="hidden lg:flex items-center justify-end gap-0.5">
                      {activeHabits.length > 1 && (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            disabled={isFirst || updateHabit.isPending}
                            onClick={() => handleMoveHabit(habitIdx, -1)}
                            aria-label={`Đưa thói quen ${habit.name} lên`}
                            className="size-7 text-ink-muted hover:text-ink"
                          >
                            <ChevronUp className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            disabled={isLast || updateHabit.isPending}
                            onClick={() => handleMoveHabit(habitIdx, 1)}
                            aria-label={`Đưa thói quen ${habit.name} xuống`}
                            className="size-7 text-ink-muted hover:text-ink"
                          >
                            <ChevronDown className="size-3.5" aria-hidden="true" />
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEditDialog(habit)}
                        aria-label={`Chỉnh sửa thói quen ${habit.name}`}
                        className="size-8 text-ink-muted hover:text-ink"
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Biểu đồ duy trì thói quen 13 tuần gần nhất */}
      {!habitsQuery.isLoading && !habitsQuery.isError && activeHabits.length > 0 && (
        <ActivityChart13Weeks
          habits={activeHabits}
          habitLogs={logsQuery.logs}
          todayVn={todayVn}
          weekStartsOn={preferences.weekStartsOn}
        />
      )}

      {/* Thói quen đã lưu trữ */}
      {!habitsQuery.isLoading && !habitsQuery.isError && archivedHabits.length > 0 && (
        <Card className="min-w-0 py-0 overflow-hidden bg-surface/80">
          <button
            type="button"
            onClick={() => setArchivedOpen((prev) => !prev)}
            aria-expanded={archivedOpen}
            aria-controls="archived-habits-panel"
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2/60 transition-colors cursor-pointer min-h-11"
          >
            <span className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary">
              <Archive className="size-4 text-ink-muted shrink-0" aria-hidden="true" />
              <span>Đã lưu trữ ({archivedHabits.length})</span>
            </span>
            <ChevronDown
              className={cn(
                'size-4 text-ink-muted transition-transform duration-180 shrink-0',
                archivedOpen && 'rotate-180'
              )}
              aria-hidden="true"
            />
          </button>

          {archivedOpen && (
            <div
              id="archived-habits-panel"
              className="border-t border-border divide-y divide-border"
            >
              {archivedHabits.map((habit) => {
                const colorMeta = getHabitColorMeta(habit.color);
                const isArmed = armedHardDeleteId === habit.id;
                const archivedDateLabel = habit.archivedAt
                  ? formatVnShortDate(isoToDateVn(habit.archivedAt))
                  : null;

                return (
                  <div
                    key={habit.id}
                    className="px-4 py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between min-w-0 bg-bg/50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="size-2.5 rounded-full shrink-0 opacity-60"
                        style={{ backgroundColor: colorMeta.dotVar }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink-secondary truncate">
                          {habit.name}
                        </p>
                        <p className="text-xs text-ink-muted font-mono tabular-nums">
                          Mục tiêu {habit.targetPerWeek}/tuần
                          {archivedDateLabel ? ` · Lưu trữ ${archivedDateLabel}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={updateHabit.isPending || deleteHabit.isPending}
                        onClick={() => handleRestoreHabit(habit)}
                        className="min-h-10 sm:min-h-8 bg-surface"
                      >
                        <RotateCcw className="size-3.5 text-accent" aria-hidden="true" />
                        <span>Khôi phục</span>
                      </Button>
                      <Button
                        type="button"
                        variant={isArmed ? 'destructive' : 'ghost'}
                        size="sm"
                        disabled={updateHabit.isPending || deleteHabit.isPending}
                        onClick={() => handleHardDeleteClick(habit)}
                        aria-label={
                          isArmed
                            ? `Xác nhận xoá hẳn thói quen ${habit.name}`
                            : `Xoá hẳn thói quen ${habit.name}`
                        }
                        className={cn(
                          'min-h-10 sm:min-h-8',
                          !isArmed && 'text-ink-muted hover:text-status-danger-fg'
                        )}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        <span>{isArmed ? 'Xoá hẳn?' : 'Xoá'}</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Lối tắt nhẹ nhàng sang Mục tiêu cho ai tìm bảng Lộ trình 90 ngày */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/75 bg-surface/60 px-3.5 py-2.5 text-xs text-ink-muted">
        <span>Bảng chỉ tiêu và nhật ký Lộ trình 90 ngày đã được gom gọn tại mục Mục tiêu.</span>
        <button
          type="button"
          onClick={() => startTransition(() => navigate('/goals'))}
          className="inline-flex items-center gap-1 font-medium text-accent hover:underline cursor-pointer shrink-0 min-h-8"
        >
          <span>Mở Mục tiêu</span>
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <HabitDialog open={dialogOpen} onOpenChange={setDialogOpen} habit={editingHabit} />
    </div>
  );
}
