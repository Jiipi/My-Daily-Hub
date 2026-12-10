import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Lock,
  Plus,
  Repeat
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import {
  CALENDAR_DND_PLUGINS,
  CALENDAR_DND_SENSORS,
  DragDropProvider,
  useDraggable,
  type DragPayload,
  type DropTargetData
} from '@/lib/dnd-adapter';
import { usePreferences, useUpdatePreferences } from '@/features/preferences/queries';
import { useTrackerDocs } from '@/features/tracker/queries';
import { useTasks, useUpdateTask } from '@/features/tasks/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import {
  addMinutesVnDateTime,
  minutesToHHmm,
  parseLocalTimeMinutes
} from '../../../shared/event-layout';
import { dayOfWeekVn } from '../../../shared/roadmap/logic';
import { WD_FULL } from '../../../shared/roadmap/plan';
import type { CalendarViewMode, PlannerTask, UnifiedCalendarItem } from '../../../shared/types';
import { EVENT_COLOR_META } from './event-styles';
import { calendarItemToDraft, EventDialog, type EventDialogDraft } from './EventDialog';
import { MiniCalendar } from './MiniCalendar';
import { useCalendarRange, useCreateEvent, useDeleteEvent, useUpdateEvent } from './queries';
import { TimeGrid } from './TimeGrid';

function getWeekStart(dateVn: string, weekStartsOn: 0 | 1): string {
  const dow = dayOfWeekVn(dateVn);
  const delta = weekStartsOn === 1 ? -((dow + 6) % 7) : -dow;
  return addDaysVn(dateVn, delta);
}

function buildMonthCells(dateVn: string, weekStartsOn: 0 | 1): string[] {
  const first = `${dateVn.slice(0, 7)}-01`;
  const start = getWeekStart(first, weekStartsOn);
  return Array.from({ length: 42 }, (_, i) => addDaysVn(start, i));
}

function itemSpansDay(it: UnifiedCalendarItem, dateVn: string): boolean {
  const startD = it.startAt.slice(0, 10);
  const endD = it.endAt.slice(0, 10);
  if (it.allDay) {
    return dateVn >= startD && dateVn <= endD;
  }
  const nextD = addDaysVn(dateVn, 1);
  return it.startAt < `${nextD}T00:00` && it.endAt > `${dateVn}T00:00`;
}

function formatAgendaEventTime(ev: UnifiedCalendarItem, dateVn: string): string {
  const startD = ev.startAt.slice(0, 10);
  const endD = ev.endAt.slice(0, 10);
  if (ev.allDay) {
    if (startD !== endD) {
      return `Cả ngày (${startD.slice(8, 10)}/${startD.slice(5, 7)}–${endD.slice(8, 10)}/${endD.slice(5, 7)})`;
    }
    return 'Cả ngày';
  }
  if (startD < dateVn && endD > dateVn) return 'Nhiều ngày';
  if (startD < dateVn) return `00:00–${ev.endAt.slice(11, 16)} (tiếp)`;
  if (endD > dateVn) {
    return `${ev.startAt.slice(11, 16)}–24:00 (→ ${endD.slice(8, 10)}/${endD.slice(5, 7)})`;
  }
  return `${ev.startAt.slice(11, 16)}–${ev.endAt.slice(11, 16)}`;
}

function DraggableUnscheduledTask({ task }: { task: PlannerTask }) {
  const { ref, handleRef, isDragging } = useDraggable<DragPayload>({
    id: `unscheduled-task:${task.id}`,
    data: {
      kind: 'task-item',
      id: task.id,
      durationMin: 60,
      title: task.title
    }
  });

  const mergedRef = useCallback(
    (el: HTMLDivElement | null) => {
      ref(el);
      handleRef(el);
    },
    [ref, handleRef]
  );

  return (
    <div
      ref={mergedRef}
      data-testid={`cal-draggable-task-${task.id}`}
      className={cn(
        'rounded-lg border border-border bg-bg px-2.5 py-2 text-xs flex items-center gap-2 cursor-grab active:cursor-grabbing select-none touch-none hover:border-border-strong transition-colors',
        isDragging && 'opacity-45 ring-2 ring-accent'
      )}
    >
      <GripVertical className="size-3.5 text-ink-muted shrink-0" />
      <span className="truncate flex-1 font-medium text-ink">{task.title}</span>
    </div>
  );
}

export function CalendarPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { preferences } = usePreferences();
  const updatePrefs = useUpdatePreferences();
  const { state: trackerState } = useTrackerDocs();

  const todayVn = useTodayVn();
  const [selectedDate, setSelectedDate] = useState(todayVn);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [scrollToNowNonce, setScrollToNowNonce] = useState(0);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const [view, setView] = useState<CalendarViewMode>(() => {
    const param = searchParams.get('view') as CalendarViewMode | null;
    if (param && ['month', 'week', 'day', 'agenda'].includes(param)) return param;
    if (typeof window !== 'undefined' && window.innerWidth < 768) return 'agenda';
    return preferences.defaultCalendarView;
  });

  useEffect(() => {
    const param = searchParams.get('view') as CalendarViewMode | null;
    if (param && ['month', 'week', 'day', 'agenda'].includes(param)) {
      setView(param);
    }
  }, [searchParams]);

  const changeView = (next: CalendarViewMode) => {
    setView(next);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('view', next);
    setSearchParams(nextParams, { replace: true });
  };

  // Compute date range for API query (trên mobile < 768px, chế độ Tuần hiển thị gọn 3 ngày không ép 680px)
  const range = useMemo(() => {
    if (view === 'day') {
      return { from: selectedDate, to: selectedDate, days: [selectedDate] };
    }
    if (view === 'week') {
      if (isMobileViewport) {
        const days = Array.from({ length: 3 }, (_, i) => addDaysVn(selectedDate, i));
        return { from: days[0], to: days[days.length - 1], days };
      }
      const start = getWeekStart(selectedDate, preferences.weekStartsOn);
      const days = Array.from({ length: 7 }, (_, i) => addDaysVn(start, i));
      return { from: days[0], to: days[6], days };
    }
    if (view === 'agenda') {
      const days = Array.from({ length: 14 }, (_, i) => addDaysVn(selectedDate, i));
      return { from: days[0], to: days[days.length - 1], days };
    }
    const cells = buildMonthCells(selectedDate, preferences.weekStartsOn);
    return { from: cells[0], to: cells[cells.length - 1], days: cells };
  }, [view, selectedDate, preferences.weekStartsOn, isMobileViewport]);

  const calendarQuery = useCalendarRange(range.from, range.to);
  const tasksQuery = useTasks({ status: 'todo' });
  const dnaQuery = useQuery({
    queryKey: ['profile-dna'],
    queryFn: () => api.getProfileDna(),
    staleTime: 5 * 60_000
  });
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();
  const updateTask = useUpdateTask();

  const items = calendarQuery.data?.items ?? [];
  const unscheduledTasks = useMemo(
    () => (tasksQuery.data?.tasks ?? []).filter((t) => !t.scheduledStart && t.status === 'todo'),
    [tasksQuery.data?.tasks]
  );

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState<EventDialogDraft | null>(null);

  const openNewEvent = (dateVn = selectedDate, startMin = 9 * 60) => {
    const startHHmm = minutesToHHmm(startMin);
    const endIso = addMinutesVnDateTime(`${dateVn}T${startHHmm}`, 60);
    setDraft({
      title: '',
      notes: '',
      dateVn,
      startTime: startHHmm,
      endTime: endIso.slice(11, 16),
      allDay: false,
      color: 'cobalt',
      category: 'general',
      locationMode: 'indoor',
      formality: 'casual'
    });
    setDialogOpen(true);
  };

  const openEditEvent = (item: UnifiedCalendarItem) => {
    setDraft(calendarItemToDraft(item));
    setDialogOpen(true);
  };

  const stepRange = (dir: 1 | -1) => {
    setSlideDir(dir);
    if (view === 'day') setSelectedDate((d) => addDaysVn(d, dir));
    else if (view === 'week') setSelectedDate((d) => addDaysVn(d, dir * (isMobileViewport ? 3 : 7)));
    else if (view === 'agenda') setSelectedDate((d) => addDaysVn(d, dir * 14));
    else {
      const y = Number(selectedDate.slice(0, 4));
      const m = Number(selectedDate.slice(5, 7));
      const dt = new Date(Date.UTC(y, m - 1 + dir, 1));
      setSelectedDate(
        `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-01`
      );
    }
  };

  const handleDragEnd = (event: {
    canceled: boolean;
    operation: {
      source: { data: Record<string, unknown> } | null;
      target: { data: Record<string, unknown> } | null;
    };
  }) => {
    if (event.canceled) return;
    const src = event.operation.source?.data as DragPayload | undefined;
    const tgt = event.operation.target?.data as DropTargetData | undefined;
    if (!src || !tgt || tgt.kind !== 'time-slot' || !tgt.dateVn || tgt.startMin === undefined) {
      return;
    }

    const duration = Math.max(15, src.durationMin ?? 60);
    const startMin = tgt.startMin;
    const targetDateVn = tgt.dateVn;
    const nextStart = `${targetDateVn}T${minutesToHHmm(startMin)}`;
    const nextEnd = addMinutesVnDateTime(nextStart, duration);

    if (src.kind === 'task-item') {
      updateTask.mutate(
        {
          id: src.id,
          payload: {
            dueDateVn: targetDateVn,
            scheduledStart: nextStart,
            scheduledEnd: nextEnd
          }
        },
        {
          onSuccess: () => {
            toast.success(
              `Đã xếp "${src.title ?? 'việc'}" vào ${formatDdMmVn(targetDateVn)} ${minutesToHHmm(startMin)}`
            );
          }
        }
      );
      return;
    }

    if (src.kind === 'calendar-event') {
      if (src.source === 'task' && typeof src.taskId === 'string') {
        updateTask.mutate(
          {
            id: src.taskId,
            payload: {
              dueDateVn: tgt.dateVn,
              scheduledStart: nextStart,
              scheduledEnd: nextEnd
            }
          },
          {
            onSuccess: () => {
              toast.success(`Đã dời lịch việc sang ${minutesToHHmm(startMin)}`);
            }
          }
        );
      } else {
        const draggedItem = items.find((it) => it.source === 'planner' && it.id === src.id);
        if (draggedItem?.isRecurring && draggedItem.masterEventId) {
          const masterId = draggedItem.masterEventId;
          const occDate = draggedItem.occurrenceDateVn ?? src.sourceDateVn;
          if (occDate === targetDateVn) {
            const masterBaseDate = draggedItem.masterStartDateVn ?? targetDateVn;
            const seriesStart = `${masterBaseDate}T${minutesToHHmm(startMin)}`;
            const seriesEnd = addMinutesVnDateTime(seriesStart, duration);
            updateEvent.mutate(
              {
                id: masterId,
                payload: { startAt: seriesStart, endAt: seriesEnd }
              },
              {
                onSuccess: () => {
                  toast.success(`Đã đổi giờ chuỗi lặp sang ${minutesToHHmm(startMin)}`);
                }
              }
            );
          } else if (occDate) {
            // Dời riêng 1 buổi sang ngày khác: tạo sự kiện lẻ ngày mới & bỏ buổi ngày cũ
            createEvent.mutate(
              {
                title: draggedItem.title,
                notes: draggedItem.notes,
                startAt: nextStart,
                endAt: nextEnd,
                allDay: false,
                color: draggedItem.color,
                category: draggedItem.category,
                locationMode: draggedItem.locationMode,
                formality: draggedItem.formality
              },
              {
                onSuccess: () => {
                  deleteEvent.mutate({ id: masterId, occurrenceDate: occDate });
                  toast.success(
                    `Đã dời riêng buổi ${formatDdMmVn(occDate)} sang ${formatDdMmVn(targetDateVn)} ${minutesToHHmm(startMin)}`
                  );
                }
              }
            );
          }
          return;
        }

        updateEvent.mutate(
          {
            id: draggedItem?.masterEventId ?? src.id,
            payload: { startAt: nextStart, endAt: nextEnd }
          },
          {
            onSuccess: () => {
              toast.success(`Đã dời sự kiện sang ${minutesToHHmm(startMin)}`);
            }
          }
        );
      }
    }
  };

  const handleResizeDuration = (item: UnifiedCalendarItem, nextDurationMin: number) => {
    const nextEnd = addMinutesVnDateTime(item.startAt, nextDurationMin);
    const endHHmm = nextEnd.slice(11, 16);
    if (item.source === 'task' && item.taskId) {
      updateTask.mutate(
        {
          id: item.taskId,
          payload: { scheduledEnd: nextEnd }
        },
        {
          onSuccess: () => {
            toast.success(`Đã đổi thời lượng đến ${endHHmm}`);
          }
        }
      );
    } else if (item.source === 'planner') {
      const targetId = item.masterEventId ?? item.id;
      const masterStartAt =
        item.isRecurring && item.masterStartDateVn
          ? `${item.masterStartDateVn}T${item.startAt.slice(11, 16)}`
          : item.startAt;
      const masterEndAt = addMinutesVnDateTime(masterStartAt, nextDurationMin);
      updateEvent.mutate(
        {
          id: targetId,
          payload: item.isRecurring
            ? { startAt: masterStartAt, endAt: masterEndAt }
            : { endAt: nextEnd }
        },
        {
          onSuccess: () => {
            toast.success(
              item.isRecurring
                ? `Đã đổi thời lượng chuỗi lặp đến ${endHHmm}`
                : `Đã đổi thời lượng đến ${endHHmm}`
            );
          }
        }
      );
    }
  };

  const rangeTitle = useMemo(() => {
    const monthNum = Number(selectedDate.slice(5, 7));
    const yearNum = Number(selectedDate.slice(0, 4));
    if (view === 'day') {
      const dow = dayOfWeekVn(selectedDate);
      return `${WD_FULL[dow]}, ${Number(selectedDate.slice(8, 10))}/${monthNum}/${yearNum}`;
    }
    return `Tháng ${String(monthNum).padStart(2, '0')}, ${yearNum}`;
  }, [selectedDate, view]);

  const monthHeaders =
    preferences.weekStartsOn === 1
      ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
      : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

  return (
    <DragDropProvider
      plugins={CALENDAR_DND_PLUGINS}
      sensors={CALENDAR_DND_SENSORS}
      onDragEnd={handleDragEnd}
    >
      <div className="space-y-5">
        {/* Calendar Toolbar */}
        <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink mr-1">
              {rangeTitle}
            </h1>
            <div className="inline-flex items-center rounded-md border border-border bg-surface p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => stepRange(-1)}
                aria-label="Khoảng trước"
                className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedDate(todayVn);
                  setScrollToNowNonce((n) => n + 1);
                }}
                className="min-h-11 sm:min-h-7 px-2.5 text-xs"
              >
                Hôm nay
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => stepRange(1)}
                aria-label="Khoảng sau"
                className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 h-9 text-xs font-medium text-ink-secondary cursor-pointer">
              <Switch
                size="sm"
                checked={preferences.showTemplateSchedule}
                onCheckedChange={(v) =>
                  updatePrefs.mutate({ showTemplateSchedule: Boolean(v) })
                }
              />
              <span>Khung mẫu</span>
            </label>

            <div
              role="group"
              aria-label="Chế độ xem lịch"
              className="inline-flex rounded-md border border-border bg-surface-2 p-0.5"
            >
              {(
                [
                  ['month', 'Tháng'],
                  ['week', isMobileViewport ? '3 ngày' : 'Tuần'],
                  ['day', 'Ngày'],
                  ['agenda', 'Lịch trình']
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => changeView(mode)}
                  aria-pressed={view === mode}
                  className={cn(
                    'px-2.5 h-8 rounded-[6px] text-xs font-medium transition-colors cursor-pointer',
                    view === mode
                      ? 'bg-surface text-ink shadow-[var(--shadow-sm)] font-semibold'
                      : 'text-ink-muted hover:text-ink'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <Button size="sm" className="h-9" onClick={() => openNewEvent()}>
              <Plus className="size-4" />
              <span>Sự kiện</span>
            </Button>
          </div>
        </section>

        {/* Workspace Layout: Desktop Left Rail + Main Calendar Surface */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[248px_minmax(0,1fr)] items-start">
          {/* Side rail: MiniCalendar + Unscheduled Tasks Dock */}
          <aside className="hidden xl:block space-y-4 sticky top-20">
            <MiniCalendar
              selectedDateVn={selectedDate}
              todayVn={todayVn}
              weekStartsOn={preferences.weekStartsOn}
              onSelectDate={(d) => {
                setSelectedDate(d);
                if (view === 'month') changeView('day');
              }}
            />

            <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Kéo việc vào lịch
                </h2>
                <span className="font-mono text-[11px] text-ink-muted">
                  {unscheduledTasks.length}
                </span>
              </div>
              {unscheduledTasks.length === 0 ? (
                <p className="text-xs text-ink-muted py-2">
                  Không có việc nào chưa xếp giờ.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {unscheduledTasks.slice(0, 12).map((t) => (
                    <DraggableUnscheduledTask key={t.id} task={t} />
                  ))}
                </div>
              )}
            </div>
          </aside>

          {/* Animated View Surface (10px horizontal slide) */}
          <div className="min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${view}-${range.from}`}
                initial={{ opacity: 0, x: slideDir * 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: slideDir * -10 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                {(view === 'week' || view === 'day') && (
                  <TimeGrid
                    days={range.days}
                    todayVn={todayVn}
                    scrollToNowNonce={scrollToNowNonce}
                    items={items}
                    trackerState={trackerState}
                    showTemplateSchedule={preferences.showTemplateSchedule}
                    deepWorkWindow={dnaQuery.data?.boundaries.deepWorkWindow}
                    timeFormat={preferences.timeFormat}
                    onClickSlot={(d, m) => openNewEvent(d, m)}
                    onEditEvent={openEditEvent}
                    onDeleteEvent={(id, occurrenceDate) =>
                      deleteEvent.mutate({ id, occurrenceDate })
                    }
                    onToggleTask={(taskId, done) =>
                      updateTask.mutate({
                        id: taskId,
                        payload: { status: done ? 'done' : 'todo' }
                      })
                    }
                    onUnscheduleTask={(taskId) =>
                      updateTask.mutate({
                        id: taskId,
                        payload: { scheduledStart: null, scheduledEnd: null }
                      })
                    }
                    onResizeDuration={handleResizeDuration}
                  />
                )}

                {view === 'month' && (
                  <div className="rounded-[var(--radius-lg)] border border-border bg-surface overflow-hidden">
                    <div className="grid grid-cols-7 border-b border-border bg-surface-2/60">
                      {monthHeaders.map((h) => (
                        <div
                          key={h}
                          className="py-2 text-center text-xs font-mono font-medium text-ink-muted border-r last:border-r-0 border-border"
                        >
                          {h}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7">
                      {range.days.map((d) => {
                        const inMonth = d.slice(0, 7) === selectedDate.slice(0, 7);
                        const isToday = d === todayVn;
                        const dayItems = items.filter((it) => itemSpansDay(it, d));
                        return (
                          <div
                            key={d}
                            onClick={() => openNewEvent(d, 9 * 60)}
                            className={cn(
                              'min-h-24 p-1.5 border-b border-r border-border flex flex-col gap-1 cursor-pointer hover:bg-surface-2/40 transition-colors',
                              !inMonth && 'bg-bg/50 opacity-55'
                            )}
                          >
                            <div className="flex items-center justify-between">
                              <span
                                className={cn(
                                  'font-mono text-xs tabular-nums size-6 rounded-full flex items-center justify-center',
                                  isToday
                                    ? 'bg-accent text-accent-fg font-semibold'
                                    : 'text-ink-secondary'
                                )}
                              >
                                {Number(d.slice(8, 10))}
                              </span>
                            </div>
                            <div className="space-y-0.5">
                              {dayItems.slice(0, 3).map((ev) => {
                                const meta = EVENT_COLOR_META[ev.color] ?? EVENT_COLOR_META.cobalt;
                                const isContinuation = ev.startAt.slice(0, 10) < d;
                                return (
                                  <button
                                    key={`${ev.source}-${ev.id}`}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (!ev.readonly && ev.source === 'planner') {
                                        openEditEvent(ev);
                                      } else {
                                        setSelectedDate(d);
                                        changeView('day');
                                      }
                                    }}
                                    className={cn(
                                      'w-full text-left truncate rounded px-1.5 py-0.5 text-[11px] font-medium border cursor-pointer inline-flex items-center gap-1',
                                      meta.bg,
                                      meta.fg,
                                      meta.border
                                    )}
                                  >
                                    {ev.isRecurring && <Repeat className="size-2.5 shrink-0" aria-hidden="true" />}
                                    {!ev.allDay && (
                                      <span className="font-mono text-[10px] shrink-0">
                                        {isContinuation ? '↪' : ev.startAt.slice(11, 16)}
                                      </span>
                                    )}
                                    <span className="truncate">{ev.title}</span>
                                  </button>
                                );
                              })}
                              {dayItems.length > 3 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedDate(d);
                                    changeView('day');
                                  }}
                                  className="text-[10px] font-mono text-accent hover:underline px-1 cursor-pointer text-left"
                                >
                                  +{dayItems.length - 3} mục khác
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {view === 'agenda' && (
                  <div className="space-y-3">
                    {range.days.map((d) => {
                      const dayItems = items
                        .filter((it) => itemSpansDay(it, d))
                        .sort((a, b) => {
                          const aTop = a.allDay || a.startAt.slice(0, 10) < d ? -1 : parseLocalTimeMinutes(a.startAt);
                          const bTop = b.allDay || b.startAt.slice(0, 10) < d ? -1 : parseLocalTimeMinutes(b.startAt);
                          return aTop - bTop;
                        });
                      const dow = dayOfWeekVn(d);
                      const isToday = d === todayVn;
                      if (dayItems.length === 0 && !isToday) return null;
                      return (
                        <Card key={d} className={cn(isToday && 'border-accent/40')}>
                          <CardContent className="p-4 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-display text-base font-semibold text-ink">
                                  {WD_FULL[dow]}, {Number(d.slice(8, 10))}/{Number(d.slice(5, 7))}
                                </span>
                                {isToday && <Badge>Hôm nay</Badge>}
                              </div>
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() => openNewEvent(d, 9 * 60)}
                              >
                                <Plus className="size-3.5" />
                                <span>Thêm</span>
                              </Button>
                            </div>
                            {dayItems.length === 0 ? (
                              <p className="text-xs text-ink-muted">
                                Chưa có sự kiện nào trong ngày này.
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                {dayItems.map((ev) => {
                                  const meta = EVENT_COLOR_META[ev.color] ?? EVENT_COLOR_META.cobalt;
                                  return (
                                    <div
                                      key={`${ev.source}-${ev.id}`}
                                      onClick={() => !ev.readonly && ev.source === 'planner' && openEditEvent(ev)}
                                      className={cn(
                                        'rounded-lg border border-l-[3px] px-3 py-2 flex items-center justify-between gap-3',
                                        meta.bg,
                                        meta.fg,
                                        meta.border,
                                        !ev.readonly && ev.source === 'planner' && 'cursor-pointer'
                                      )}
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                          {ev.readonly && <Lock className="size-3 shrink-0" aria-hidden="true" />}
                                          {ev.isRecurring && <Repeat className="size-3 shrink-0 opacity-80" aria-hidden="true" />}
                                          <span className="text-sm font-medium truncate">{ev.title}</span>
                                        </div>
                                        {ev.source === 'google' && (
                                          <span className="text-[11px]">Google · Chỉ đọc</span>
                                        )}
                                      </div>
                                      <span className="font-mono text-xs tabular-nums shrink-0">
                                        {formatAgendaEventTime(ev, d)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                    {items.length === 0 && (
                      <Card>
                        <CardContent className="py-10 text-center space-y-2">
                          <CalendarDays className="size-8 mx-auto text-ink-muted" />
                          <p className="text-sm font-medium text-ink">14 ngày tới đang khá thoáng</p>
                          <Button size="sm" onClick={() => openNewEvent()}>
                            + Tạo sự kiện đầu tiên
                          </Button>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      <EventDialog open={dialogOpen} onOpenChange={setDialogOpen} draft={draft} />
    </DragDropProvider>
  );
}
