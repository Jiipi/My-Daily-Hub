import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import NumberFlow from '@number-flow/react';
import {
  Archive,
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
  Trash2,
  TrendingDown,
  Wallet
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { useTrackerDocs } from '@/features/tracker/queries';
import { TrackerLoadGuard } from '@/features/tracker/TrackerLoadGuard';
import { addDaysVn } from '../../../shared/date-vn';
import {
  MONDAY_FIRST_ORDER,
  ROADMAP_DAYS,
  WD_FULL,
  WD_SHORT
} from '../../../shared/roadmap/plan';
import {
  calWeekDays,
  cellState,
  clampPlanWeek,
  computeStreak,
  computeWeekGoals,
  dayOfWeekVn,
  dayStatus,
  formatMoneyShort,
  formatNumberVi,
  formatVnShortDate,
  getCvTargetForPlanWeek,
  getDayDoc,
  getRoadmapStartVn,
  isAfterPlan,
  isGrabDay,
  phaseOfWeek,
  planWeeksCount,
  startOffsetOf,
  weekDays,
  weekOfPlanDay,
  weekSlots,
  type CellStateKind
} from '../../../shared/roadmap/logic';
import type { Habit } from '../../../shared/types';
import { ActivityChart13Weeks } from './ActivityChart13Weeks';
import { getHabitColorMeta } from './colors';
import { HabitDialog } from './HabitDialog';
import {
  useDeleteHabit,
  useHabitLogs,
  useHabits,
  useUpdateHabit,
  useUpsertHabitLog
} from './queries';

const CELL_STATE_LABEL: Record<CellStateKind, string> = {
  full: 'Ngày đủ',
  min: 'Giữ chuỗi',
  miss: 'Bỏ lỡ',
  fut: 'Chưa tới'
};

function computeCustomHabitStreak(habitId: string, logKeys: Set<string>, todayVn: string): number {
  let cursor = todayVn;
  if (!logKeys.has(`${habitId}:${cursor}`)) {
    cursor = addDaysVn(cursor, -1);
  }
  let count = 0;
  while (count < 400 && logKeys.has(`${habitId}:${cursor}`)) {
    count++;
    cursor = addDaysVn(cursor, -1);
  }
  return count;
}

export function HabitsPage() {
  const navigate = useNavigate();
  const todayVn = useTodayVn();
  const tracker = useTrackerDocs();
  const state = tracker.state;
  const roadmapStartVn = getRoadmapStartVn(state);
  const roadmapOffset = startOffsetOf(roadmapStartVn);
  const totalPlanWeeks = planWeeksCount(roadmapStartVn);
  const planCompleted = isAfterPlan(todayVn, roadmapStartVn);
  const currentPlanWeek = weekOfPlanDay(todayVn, roadmapStartVn);

  const [selectedWeek, setSelectedWeek] = useState<number>(currentPlanWeek);
  const [calWeekAnchor, setCalWeekAnchor] = useState<string>(todayVn);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [armedHardDeleteId, setArmedHardDeleteId] = useState<string | null>(null);
  const hardDeleteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSelectedWeek(weekOfPlanDay(todayVn, roadmapStartVn));
  }, [roadmapStartVn, todayVn]);

  useEffect(() => {
    return () => {
      if (hardDeleteTimerRef.current !== null) {
        window.clearTimeout(hardDeleteTimerRef.current);
      }
    };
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

    // Fallback when two neighbors have identical or adjacent sortOrder integers
    const currentOrder = current.sortOrder;
    const neighborOrder =
      neighbor.sortOrder === currentOrder
        ? currentOrder + direction * 10
        : neighbor.sortOrder;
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

  // Sau ngày 90, lưới thói quen cá nhân tự chuyển sang tuần lịch thường để vẫn tick & giữ streak liên tục
  const fullMonToSun = useMemo(
    () =>
      planCompleted
        ? calWeekDays(calWeekAnchor)
        : Array.from({ length: 7 }, (_, i) =>
            addDaysVn(roadmapStartVn, (selectedWeek - 1) * 7 + i - roadmapOffset)
          ),
    [planCompleted, calWeekAnchor, selectedWeek, roadmapStartVn, roadmapOffset]
  );

  const logsRange = useMemo(() => {
    const planStartMon = addDaysVn(roadmapStartVn, -roadmapOffset);
    const planEndSun = addDaysVn(roadmapStartVn, ROADMAP_DAYS - 1);
    const lookbackStart = addDaysVn(todayVn, -90);
    const activeWeekStart = fullMonToSun[0] ?? todayVn;
    const activeWeekEnd = fullMonToSun[6] ?? todayVn;
    const from = [lookbackStart, planStartMon, activeWeekStart].sort()[0];
    const to = [todayVn, planEndSun, activeWeekEnd].sort().at(-1) ?? todayVn;
    return { from, to };
  }, [todayVn, fullMonToSun, roadmapStartVn, roadmapOffset]);

  const logsQuery = useHabitLogs(logsRange.from, logsRange.to);

  const slots = useMemo(
    () => weekSlots(selectedWeek, roadmapStartVn),
    [selectedWeek, roadmapStartVn]
  );
  const ks = useMemo(() => weekDays(selectedWeek, roadmapStartVn), [selectedWeek, roadmapStartVn]);

  const streakDays = useMemo(() => computeStreak(state, todayVn), [state, todayVn]);

  const weekSummary = useMemo(() => {
    const n = ks.length;
    const freeCount = ks.filter((k) => !isGrabDay(state, k)).length;
    const grabCount = n - freeCount;
    const counted = ks.filter((k) => dayStatus(state, k) !== 'none').length;
    const isCurrentWeek = ks.includes(todayVn);
    const groups = computeWeekGoals(state, ks, getCvTargetForPlanWeek(selectedWeek));
    const savedVnd = ks.reduce((sum, k) => sum + (Number(getDayDoc(state, k).money) || 0), 0);

    const goals = groups
      .flatMap(([, ms]) => ms)
      .filter((m) => m.t > 0)
      .map((m) => ({ l: m.l, r: m.v / m.t }))
      .sort((a, b) => a.r - b.r);

    const left = ks.filter((k) => k > todayVn).length;
    let tip: string;
    let tipTone: 'neutral' | 'success' | 'warning';

    if (ks.length > 0 && ks[0] > todayVn) {
      tip = `Tuần ${selectedWeek} chưa bắt đầu.`;
      tipTone = 'neutral';
    } else if (!goals.length || goals[0].r >= 1) {
      tip = `Tuần ${selectedWeek} đã đạt đủ chỉ tiêu.`;
      tipTone = 'success';
    } else if (isCurrentWeek) {
      tip = `Thấp nhất: ${goals[0].l} · ${left ? `còn ${left} ngày.` : 'ngày cuối tuần.'}`;
      tipTone = 'warning';
    } else {
      tip = `Thấp nhất tuần ${selectedWeek}: ${goals[0].l}.`;
      tipTone = 'warning';
    }

    return {
      n,
      grabCount,
      counted,
      isCurrentWeek,
      groups,
      savedVnd,
      tip,
      tipTone
    };
  }, [ks, selectedWeek, state, todayVn]);

  const habitLogKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const log of logsQuery.logs) {
      if (log.value > 0) {
        set.add(`${log.habitId}:${log.dateVn}`);
      }
    }
    return set;
  }, [logsQuery.logs]);

  const todayHabitsDoneCount = useMemo(
    () => activeHabits.filter((h) => habitLogKeySet.has(`${h.id}:${todayVn}`)).length,
    [activeHabits, habitLogKeySet, todayVn]
  );

  const openDayInToday = (dateKey: string) => {
    startTransition(() => {
      navigate(`/?date=${dateKey}`);
    });
  };

  const openCreateDialog = () => {
    setEditingHabit(null);
    setDialogOpen(true);
  };

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      setEditingHabit(null);
      setDialogOpen(true);
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
  }, []);

  const openEditDialog = (habit: Habit) => {
    setEditingHabit(habit);
    setDialogOpen(true);
  };

  const handleToggleHabitDay = (habitId: string, dateVn: string, currentlyDone: boolean) => {
    upsertHabitLog.mutate({
      habitId,
      dateVn,
      value: currentlyDone ? 0 : 1
    });
  };

  return (
    <div className="space-y-8">
      <TrackerLoadGuard
        isError={tracker.isError}
        error={tracker.error}
        isFetching={tracker.isFetching}
        onRetry={() => void tracker.refetch()}
      />

      {/* Hero Bento Masthead */}
      <section className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
            {planCompleted ? (
              <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/30 text-[11px]">
                Hoàn tất lộ trình 90 ngày
              </Badge>
            ) : (
              <>
                <span>{phaseOfWeek(selectedWeek)}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Tuần {selectedWeek}/{totalPlanWeeks}
                </span>
              </>
            )}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Thói quen &amp; Tuần
          </h1>
        </div>

        {/* Live Streak Hero KPI (single clear focus in header) */}
        <div className="bento-card flex items-center gap-3 rounded-[var(--radius-lg)] border border-accent/30 px-4 py-3 shrink-0">
          <div className="size-10 rounded-xl bg-gradient-to-br from-accent to-accent-hover text-accent-fg shadow-[0_6px_14px_-4px_var(--accent)] flex items-center justify-center shrink-0">
            <Flame className="size-4.5" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <div className="flex items-baseline gap-1.5">
              <NumberFlow
                value={streakDays}
                locales="vi-VN"
                className="font-display text-2xl font-semibold tabular-nums text-ink"
              />
              <span className="text-xs font-medium text-ink-secondary">ngày</span>
            </div>
            <div className="text-[11px] font-mono text-ink-muted">Chuỗi liên tiếp</div>
          </div>
        </div>
      </section>

      {/* SECTION 1: Tổng quan Tuần (TrackerLoadGuard handles tracker.isError at top) */}
      {!tracker.isError && (
        <section aria-labelledby="week-overview-heading" className="space-y-4">
          {tracker.isLoading ? (
            <Card>
              <CardHeader className="space-y-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-72 max-w-full" />
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: 7 }).map((_, i) => (
                    <Skeleton key={i} className="h-18 rounded-lg" />
                  ))}
                </div>
                <Skeleton className="h-11 w-full rounded-lg" />
              </CardContent>
            </Card>
          ) : (
          <Card className="min-w-0">
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Tuần trước"
                    disabled={selectedWeek <= 1}
                    onClick={() => setSelectedWeek((w) => clampPlanWeek(w - 1, roadmapStartVn))}
                    className="min-h-10 min-w-10 sm:size-9 shrink-0"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </Button>

                  <div className="min-w-0 px-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        id="week-overview-heading"
                        className="font-display text-xl sm:text-2xl font-semibold text-ink"
                      >
                        Tuần {selectedWeek}
                      </h2>
                      {weekSummary.isCurrentWeek && (
                        <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                          Tuần này
                        </Badge>
                      )}
                    </div>
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-mono tabular-nums text-ink-muted mt-0.5">
                      {ks.length > 0 && (
                        <span className="whitespace-nowrap">
                          {formatVnShortDate(ks[0])} – {formatVnShortDate(ks[ks.length - 1])}
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">
                        {weekSummary.counted}/{weekSummary.n} ngày
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{weekSummary.grabCount} Grab</span>
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Tuần sau"
                    disabled={selectedWeek >= totalPlanWeeks}
                    onClick={() => setSelectedWeek((w) => clampPlanWeek(w + 1, roadmapStartVn))}
                    className="min-h-10 min-w-10 sm:size-9 shrink-0"
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>

                {selectedWeek !== currentPlanWeek && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedWeek(currentPlanWeek)}
                    className="min-h-9"
                  >
                    Tuần hiện tại
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* 7-day clickable strip */}
              <div className="space-y-2">
                <div className="grid grid-cols-7 gap-1 sm:gap-2">
                  {slots.map((dateKey, slotIdx) => {
                    const weekdayIdx = MONDAY_FIRST_ORDER[slotIdx];
                    if (!dateKey) {
                      return (
                        <div
                          key={`empty-${slotIdx}`}
                          aria-hidden="true"
                          className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-2/40 py-2 px-1 text-center min-h-18 sm:min-h-22"
                        >
                          <span className="text-[11px] font-mono text-ink-muted">
                            {WD_SHORT[weekdayIdx]}
                          </span>
                          <span className="text-xs text-ink-muted mt-1">—</span>
                        </div>
                      );
                    }

                    const st = cellState(state, dateKey, todayVn);
                    const grab = isGrabDay(state, dateKey);
                    const isToday = dateKey === todayVn;
                    const dayNum = Number(dateKey.slice(8, 10));
                    const dow = dayOfWeekVn(dateKey);

                    const stateClasses =
                      st === 'full'
                        ? 'bg-accent text-accent-fg border-accent hover:bg-accent-hover'
                        : st === 'min'
                          ? 'bg-accent-soft text-accent-soft-fg border-accent/40 hover:border-accent'
                          : st === 'miss'
                            ? 'bg-surface-2 text-ink-secondary border-border-strong/75 hover:border-border-strong hover:text-ink'
                            : 'bg-bg text-ink-secondary border-dashed border-border hover:border-border-strong hover:text-ink';

                    return (
                      <button
                        key={dateKey}
                        type="button"
                        onClick={() => openDayInToday(dateKey)}
                        aria-label={`${WD_FULL[dow]} ${formatVnShortDate(dateKey)}, ${grab ? 'ngày Grab' : 'ngày tự do'}, ${CELL_STATE_LABEL[st]}. Bấm để mở ngày này`}
                        className={cn(
                          'flex flex-col items-center justify-between gap-1 rounded-lg border px-1 py-2 text-center transition-colors duration-120 cursor-pointer min-w-0 min-h-18 sm:min-h-22',
                          stateClasses,
                          isToday && 'ring-2 ring-ink ring-offset-2 ring-offset-surface'
                        )}
                      >
                        <span className="text-[11px] font-medium leading-none">
                          {WD_SHORT[dow]}
                        </span>
                        <span className="font-mono text-sm sm:text-base font-semibold tabular-nums leading-none">
                          {dayNum}
                        </span>
                        <div className="flex flex-col items-center gap-0.5 w-full min-w-0">
                          <span className="hidden sm:inline text-[10px] font-medium leading-tight truncate max-w-full">
                            {CELL_STATE_LABEL[st]}
                          </span>
                          {grab ? (
                            <span
                              className={cn(
                                'inline-block rounded px-1 py-px text-[9px] sm:text-[10px] font-mono font-medium leading-tight',
                                st === 'full'
                                  ? 'bg-surface text-ink'
                                  : 'bg-surface/90 text-ink-secondary border border-border/60'
                              )}
                            >
                              Grab
                            </span>
                          ) : (
                            <span
                              className="text-[9px] sm:text-[10px] leading-tight opacity-0 select-none"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Compact legend */}
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-xs bg-accent inline-block" aria-hidden="true" />
                    <span>Ngày đủ</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-xs bg-accent-soft border border-accent/40 inline-block"
                      aria-hidden="true"
                    />
                    <span>Giữ chuỗi</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-xs bg-surface-2 border border-border-strong/75 inline-block"
                      aria-hidden="true"
                    />
                    <span>Bỏ lỡ</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-xs bg-bg border border-dashed border-border inline-block"
                      aria-hidden="true"
                    />
                    <span>Chưa tới</span>
                  </span>
                </div>
              </div>

              {/* Weakest-goal callout banner */}
              <div
                role="status"
                className={cn(
                  'flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm',
                  weekSummary.tipTone === 'success'
                    ? 'bg-status-success-soft text-status-success-fg border-status-success/30'
                    : weekSummary.tipTone === 'warning'
                      ? 'bg-status-warning-soft text-status-warning-fg border-status-warning/30'
                      : 'bg-surface-2 text-ink-secondary border-border'
                )}
              >
                {weekSummary.tipTone === 'success' ? (
                  <Check className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <TrendingDown className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <p className="font-medium leading-snug">{weekSummary.tip}</p>
              </div>

              {/* Weekly goal progress bars */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {weekSummary.groups.map(([groupName, metrics]) => (
                  <div
                    key={groupName}
                    className="min-w-0 space-y-3 rounded-[var(--radius-md)] border border-border bg-bg/60 p-3.5"
                  >
                    <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-ink-muted">
                      {groupName}
                    </h3>
                    <div className="space-y-3">
                      {metrics.map((m) => {
                        const hasTarget = m.t > 0;
                        const pct = hasTarget ? Math.min(100, (m.v / m.t) * 100) : 0;
                        const achieved = hasTarget && m.v >= m.t;

                        return (
                          <div key={m.l} className="space-y-1.5 min-w-0">
                            <div className="flex items-baseline justify-between gap-2 text-sm">
                              <div className="min-w-0">
                                <span className="font-medium text-ink">{m.l}</span>
                                {m.s && <span className="block text-xs text-ink-muted">{m.s}</span>}
                              </div>
                              <span
                                className={cn(
                                  'font-mono text-xs tabular-nums shrink-0 font-medium',
                                  achieved ? 'text-status-success-fg' : 'text-ink'
                                )}
                              >
                                {hasTarget
                                  ? `${formatNumberVi(m.v)} / ${m.t}${m.u}`
                                  : `${formatNumberVi(m.v)}${m.u}`}
                              </span>
                            </div>

                            {hasTarget ? (
                              <div
                                className="h-2 w-full rounded-full bg-surface-2 overflow-hidden"
                                role="progressbar"
                                aria-label={m.l}
                                aria-valuenow={Math.round(pct)}
                                aria-valuemin={0}
                                aria-valuemax={100}
                              >
                                <div
                                  className={cn(
                                    'h-full rounded-full',
                                    achieved ? 'bg-status-success' : 'bg-accent'
                                  )}
                                  style={{ width: `${pct.toFixed(1)}%` }}
                                />
                              </div>
                            ) : (
                              <div className="h-2 w-full rounded-full border border-dashed border-border bg-surface-2/40" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <Separator />

              {/* Money saved this week */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm text-ink">
                  <Wallet className="size-4 text-accent shrink-0" aria-hidden="true" />
                  <span className="font-medium">Tiết kiệm tuần {selectedWeek}</span>
                </div>
                <div className="flex items-baseline gap-2 font-mono tabular-nums">
                  <span className="text-base font-semibold text-ink">
                    {formatMoneyShort(weekSummary.savedVnd)}
                  </span>
                  {weekSummary.savedVnd > 0 && (
                    <span className="text-xs text-ink-muted">
                      ({Math.round(weekSummary.savedVnd).toLocaleString('vi-VN')} đ)
                    </span>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
          )}
        </section>
      )}

      {/* SECTION 2: Thói quen cá nhân */}
      <section aria-labelledby="custom-habits-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="custom-habits-heading"
                className="font-display text-2xl font-semibold text-ink"
              >
                Thói quen cá nhân
              </h2>
              {activeHabits.length > 0 && (
                <span
                  className={cn(
                    'inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs tabular-nums font-medium border',
                    todayHabitsDoneCount === activeHabits.length
                      ? 'bg-status-success-soft text-status-success-fg border-status-success/35'
                      : 'bg-surface-2 text-ink-secondary border-border'
                  )}
                >
                  Hôm nay: {todayHabitsDoneCount}/{activeHabits.length} thói quen
                </span>
              )}
            </div>
            <p className="text-xs font-mono tabular-nums text-ink-muted">
              {planCompleted
                ? `${formatVnShortDate(fullMonToSun[0])}–${formatVnShortDate(fullMonToSun[6])}`
                : `Tuần ${selectedWeek} · ${formatVnShortDate(fullMonToSun[0])}–${formatVnShortDate(fullMonToSun[6])}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {planCompleted && (
              <div className="inline-flex items-center rounded-md border border-border bg-surface p-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Tuần lịch trước"
                  onClick={() => setCalWeekAnchor((d) => addDaysVn(d, -7))}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2.5 text-xs"
                  onClick={() => setCalWeekAnchor(todayVn)}
                >
                  Tuần này
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Tuần lịch sau"
                  onClick={() => setCalWeekAnchor((d) => addDaysVn(d, 7))}
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            )}
            <Button onClick={openCreateDialog} size="sm" className="min-h-10 sm:min-h-9">
              <Plus className="size-4" aria-hidden="true" />
              <span>Thói quen mới</span>
            </Button>
          </div>
        </div>

        {logsQuery.isError && (
          <ErrorState
            compact
            title="Không tải được nhật ký tick thói quen"
            onRetry={() => void logsQuery.refetch()}
          />
        )}

        {habitsQuery.isLoading ? (
          <Card>
            <CardContent className="py-5 space-y-3">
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
            description="Thêm 2–3 thói quen nhỏ hằng ngày như đọc sách, uống nước hoặc giãn cơ để duy trì chuỗi."
            action={
              <Button onClick={openCreateDialog} className="min-h-10">
                <Plus className="size-4" aria-hidden="true" />
                <span>Thêm thói quen</span>
              </Button>
            }
          />
        ) : (
          <Card className="min-w-0">
            <CardContent className="pt-4 pb-2 px-3 sm:px-4">
              <div
                aria-hidden="true"
                className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_322px_124px_96px] items-center gap-3 pb-2.5 border-b border-border text-xs font-mono text-ink-muted"
              >
                <span>Thói quen</span>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {fullMonToSun.map((d) => {
                    const dow = dayOfWeekVn(d);
                    const isToday = d === todayVn;
                    const isFuture = d > todayVn;
                    return (
                      <div
                        key={d}
                        className={cn(
                          'flex flex-col items-center leading-tight',
                          isToday && 'text-accent font-semibold',
                          isFuture && 'opacity-55'
                        )}
                      >
                        <span>{WD_SHORT[dow]}</span>
                        <span className="text-[10px] tabular-nums">{d.slice(8, 10)}</span>
                      </div>
                    );
                  })}
                </div>
                <span className="text-right">Tiến độ · Chuỗi</span>
                <span />
              </div>

              <div className="divide-y divide-border">
                {activeHabits.map((habit, habitIdx) => {
                  const colorMeta = getHabitColorMeta(habit.color);
                  const doneInWeek = fullMonToSun.filter((d) =>
                    habitLogKeySet.has(`${habit.id}:${d}`)
                  ).length;
                  const habitStreak = computeCustomHabitStreak(habit.id, habitLogKeySet, todayVn);
                  const metTarget = doneInWeek >= habit.targetPerWeek;
                  const isFirst = habitIdx === 0;
                  const isLast = habitIdx === activeHabits.length - 1;

                  return (
                    <div
                      key={habit.id}
                      className="py-3.5 first:pt-2 lg:first:pt-3.5 flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_322px_124px_96px] lg:items-center lg:gap-3 min-w-0"
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="size-3 rounded-full shrink-0"
                            style={{ backgroundColor: colorMeta.dotVar }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-ink truncate">{habit.name}</p>
                            <p className="text-xs text-ink-muted font-mono tabular-nums lg:hidden">
                              Mục tiêu {habit.targetPerWeek}/tuần
                            </p>
                          </div>
                        </div>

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
                            aria-label={`Chuỗi ${habitStreak} ngày`}
                          >
                            <Flame className="size-3.5 text-accent" aria-hidden="true" />
                            <NumberFlow value={habitStreak} locales="vi-VN" />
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

                      <div
                        role="group"
                        aria-label={`Lịch 7 ngày của ${habit.name}`}
                        className="grid grid-cols-7 gap-1 min-w-0"
                      >
                        {fullMonToSun.map((dateKey) => {
                          const dow = dayOfWeekVn(dateKey);
                          const isDone = habitLogKeySet.has(`${habit.id}:${dateKey}`);
                          const isToday = dateKey === todayVn;
                          const isFuture = dateKey > todayVn;

                          return (
                            <div key={dateKey} className="flex flex-col items-center gap-1 min-w-0">
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'lg:hidden text-[10px] font-mono tabular-nums',
                                  isToday
                                    ? 'text-accent font-semibold'
                                    : isFuture
                                      ? 'text-ink-muted opacity-55'
                                      : 'text-ink-muted'
                                )}
                              >
                                {WD_SHORT[dow]}
                              </span>
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={isDone}
                                aria-label={`${habit.name} · ${WD_FULL[dow]} ${formatVnShortDate(dateKey)}: ${isDone ? 'Đã hoàn thành' : isFuture ? 'Ngày chưa tới' : 'Chưa làm'}`}
                                onClick={() => handleToggleHabitDay(habit.id, dateKey, isDone)}
                                className="flex items-center justify-center w-full min-h-11 lg:min-h-10 rounded-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                              >
                                <span
                                  className={cn(
                                    'flex size-9 items-center justify-center rounded-lg border transition-colors duration-120',
                                    isDone
                                      ? cn(
                                          colorMeta.bgClass,
                                          colorMeta.fgClass,
                                          colorMeta.borderClass
                                        )
                                      : isFuture
                                        ? 'border-dashed border-border bg-bg/50 text-transparent opacity-55 hover:opacity-85 hover:border-border-strong'
                                        : 'border-border bg-bg text-transparent hover:border-border-strong hover:bg-surface-2',
                                    isToday && !isDone && 'border-accent/60'
                                  )}
                                >
                                  <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>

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
                          className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-ink min-w-[46px] justify-end"
                          title={`Chuỗi ${habitStreak} ngày liên tiếp`}
                        >
                          <Flame className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                          <NumberFlow value={habitStreak} locales="vi-VN" />
                          <span className="text-ink-muted">ng</span>
                        </span>
                      </div>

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
                    ? formatVnShortDate(habit.archivedAt.slice(0, 10))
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
      </section>

      {/* SECTION 3: Biểu đồ 13 tuần */}
      <section aria-labelledby="chart-13w-heading">
        <ActivityChart13Weeks
          trackerState={state}
          habits={activeHabits}
          habitLogs={logsQuery.logs}
          selectedWeek={selectedWeek}
          todayVn={todayVn}
          onSelectWeek={(w) => setSelectedWeek(clampPlanWeek(w, roadmapStartVn))}
        />
      </section>

      <HabitDialog open={dialogOpen} onOpenChange={setDialogOpen} habit={editingHabit} />
    </div>
  );
}
