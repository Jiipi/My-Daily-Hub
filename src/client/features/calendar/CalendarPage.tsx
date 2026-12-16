import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ListTodo,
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
import { usePreferences } from '@/features/preferences/queries';
import { useTrackerDocs } from '@/features/tracker/queries';
import { useTasks, useUpdateTask } from '@/features/tasks/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import { parseVietnameseQuickAdd } from '../../../shared/nl-parse';
import {
  addMinutesVnDateTime,
  computeDurationMinutesVn,
  minutesToHHmm,
  parseLocalTimeMinutes
} from '../../../shared/event-layout';
import { dayOfWeekVn, formatNumberVi } from '../../../shared/roadmap/logic';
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

function DraggableUnscheduledTask({
  task,
  onQuickSchedule
}: {
  task: PlannerTask;
  onQuickSchedule: (task: PlannerTask) => void;
}) {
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
      className={cn(
        'rounded-lg border border-border bg-bg flex items-center gap-1 hover:border-border-strong transition-colors',
        isDragging && 'opacity-45 ring-2 ring-accent'
      )}
    >
      <div
        ref={mergedRef}
        data-testid={`cal-draggable-task-${task.id}`}
        className="flex-1 min-w-0 px-2.5 py-2 text-xs flex items-center gap-1.5 cursor-grab active:cursor-grabbing select-none touch-none"
      >
        <GripVertical className="size-3.5 text-ink-muted shrink-0" aria-hidden="true" />
        <span className="truncate flex-1 font-medium text-ink">{task.title}</span>
      </div>
      <button
        type="button"
        onClick={() => onQuickSchedule(task)}
        title="Xếp nhanh vào ngày đang xem (09:00–10:00)"
        className="shrink-0 mr-1.5 rounded border border-border bg-surface px-1.5 py-1 text-[10px] font-medium text-ink-secondary hover:border-accent hover:text-accent cursor-pointer"
      >
        + Xếp
      </button>
    </div>
  );
}

function CalendarViewSkeleton({ view }: { view: CalendarViewMode }) {
  if (view === 'month') {
    return (
      <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-3 space-y-2">
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={`mh-${i}`} className="h-5 w-full rounded" />
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 35 }).map((_, i) => (
            <Skeleton key={`mc-${i}`} className="h-12 sm:h-20 w-full rounded-md" />
          ))}
        </div>
      </div>
    );
  }
  if (view === 'agenda') {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={`ag-sk-${i}`}>
            <CardContent className="p-4 space-y-2.5">
              <Skeleton className="h-5 w-40 rounded" />
              <Skeleton className="h-12 w-full rounded-lg" />
              <Skeleton className="h-12 w-5/6 rounded-lg" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-4 space-y-3">
      <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
        {Array.from({ length: 7 }).map((_, i) => (
          <Skeleton key={`th-${i}`} className="h-10 w-full rounded-md" />
        ))}
      </div>
      <div className="space-y-2.5 pt-1">
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-20 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </div>
    </div>
  );
}

export function CalendarPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { preferences } = usePreferences();
  const [showTemplateOnCalendar, setShowTemplateOnCalendar] = useState(
    preferences.showTemplateSchedule
  );
  const [userToggledTemplate, setUserToggledTemplate] = useState(false);
  const [dockSheetOpen, setDockSheetOpen] = useState(false);
  const { state: trackerState } = useTrackerDocs();

  useEffect(() => {
    if (!userToggledTemplate) {
      setShowTemplateOnCalendar(preferences.showTemplateSchedule);
    }
  }, [preferences.showTemplateSchedule, userToggledTemplate]);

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

  // Subtle range summary chip (event count + scheduled hours)
  const rangeSummary = useMemo(() => {
    if (items.length === 0) return null;
    let totalMin = 0;
    for (const it of items) {
      if (it.allDay) continue;
      totalMin += computeDurationMinutesVn(it.startAt, it.endAt, 0);
    }
    const totalHours = Math.round((totalMin / 60) * 10) / 10;
    return { count: items.length, totalHours };
  }, [items]);

  // Mobile Month View: selected day preview items
  const selectedDayMonthItems = useMemo(() => {
    if (view !== 'month') return [];
    return items
      .filter((it) => itemSpansDay(it, selectedDate))
      .sort((a, b) => {
        const aTop = a.allDay || a.startAt.slice(0, 10) < selectedDate ? -1 : parseLocalTimeMinutes(a.startAt);
        const bTop = b.allDay || b.startAt.slice(0, 10) < selectedDate ? -1 : parseLocalTimeMinutes(b.startAt);
        return aTop - bTop;
      });
  }, [view, items, selectedDate]);

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState<EventDialogDraft | null>(null);
  const [quickEventText, setQuickEventText] = useState('');

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      setDraft({
        title: '',
        notes: '',
        dateVn: selectedDate,
        startTime: '09:00',
        endTime: '10:00',
        allDay: false,
        color: 'cobalt',
        category: 'general',
        locationMode: 'indoor',
        formality: 'casual'
      });
      setDialogOpen(true);
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
  }, [selectedDate]);

  const handleQuickEventSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickEventText.trim();
    if (!raw || createEvent.isPending) return;
    const parsed = parseVietnameseQuickAdd(raw, selectedDate);
    if (!parsed.title) return;

    const targetDate = parsed.dueDateVn ?? selectedDate;
    const startAt = parsed.scheduledStart ?? `${targetDate}T09:00`;
    const endAt = parsed.scheduledEnd ?? addMinutesVnDateTime(startAt, 60);
    const lower = parsed.title.toLowerCase();
    const isGym = /gym|tập|chạy bộ|cầu lông|thể thao/.test(lower);
    const isMeet = /họp|phỏng vấn|meeting|báo cáo/.test(lower);
    const isStream = /stream|quay|dựng|video|content|tiktok|youtube/.test(lower);
    const isStudy = /học|tiếng|ngôn ngữ|đọc sách|ôn thi/.test(lower);
    const isOut = /cà phê|cafe|đi chơi|ra ngoài|grab/.test(lower);

    createEvent.mutate(
      {
        title: parsed.title,
        notes: '',
        startAt,
        endAt,
        allDay: false,
        color: isGym ? 'sage' : isStream ? 'amber' : isStudy ? 'plum' : isOut ? 'amber' : 'cobalt',
        category: isGym
          ? 'workout'
          : isMeet
            ? 'work_meeting'
            : isStream || isStudy
              ? 'deep_work'
              : isOut
                ? 'outdoor_errand'
                : 'general',
        locationMode: isOut ? 'outdoor' : 'indoor',
        formality: isGym ? 'sporty' : isMeet ? 'smart_casual' : 'casual'
      },
      {
        onSuccess: () => {
          setQuickEventText('');
          setSelectedDate(targetDate);
        }
      }
    );
  };

  const openQuickPresetEvent = (preset: {
    title: string;
    startMin: number;
    durationMin: number;
    color: EventDialogDraft['color'];
    category: EventDialogDraft['category'];
    locationMode: EventDialogDraft['locationMode'];
    formality: EventDialogDraft['formality'];
  }) => {
    const startHHmm = minutesToHHmm(preset.startMin);
    const endIso = addMinutesVnDateTime(`${selectedDate}T${startHHmm}`, preset.durationMin);
    setDraft({
      title: preset.title,
      notes: '',
      dateVn: selectedDate,
      startTime: startHHmm,
      endTime: endIso.slice(11, 16),
      allDay: false,
      color: preset.color,
      category: preset.category,
      locationMode: preset.locationMode,
      formality: preset.formality,
      preserveStyle: true
    });
    setDialogOpen(true);
  };

  const handleQuickScheduleTask = (task: PlannerTask) => {
    const startAt = `${selectedDate}T09:00`;
    const endAt = `${selectedDate}T10:00`;
    updateTask.mutate(
      {
        id: task.id,
        payload: { dueDateVn: selectedDate, scheduledStart: startAt, scheduledEnd: endAt }
      },
      {
        onSuccess: () => {
          toast.success(`Đã xếp "${task.title}" vào ${formatDdMmVn(selectedDate)} 09:00–10:00`, {
            action: {
              label: 'Hoàn tác',
              onClick: () =>
                updateTask.mutate({
                  id: task.id,
                  payload: { scheduledStart: null, scheduledEnd: null }
                })
            }
          });
        }
      }
    );
  };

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

  const handleToggleScheduledTask = (taskId: string, currentlyDone: boolean) => {
    updateTask.mutate({
      id: taskId,
      payload: { status: currentlyDone ? 'todo' : 'done' }
    });
  };

  const rangeTitle = useMemo(() => {
    const monthNum = Number(selectedDate.slice(5, 7));
    const yearNum = Number(selectedDate.slice(0, 4));
    if (view === 'day') {
      const dow = dayOfWeekVn(selectedDate);
      return `${WD_FULL[dow]}, ${Number(selectedDate.slice(8, 10))}/${monthNum}/${yearNum}`;
    }
    if (view === 'week' || view === 'agenda') {
      const startY = range.from.slice(0, 4);
      const endY = range.to.slice(0, 4);
      if (startY === endY) {
        return `${formatDdMmVn(range.from)} – ${formatDdMmVn(range.to)}, ${endY}`;
      }
      return `${formatDdMmVn(range.from)}/${startY} – ${formatDdMmVn(range.to)}/${endY}`;
    }
    return `Tháng ${String(monthNum).padStart(2, '0')}, ${yearNum}`;
  }, [selectedDate, view, range.from, range.to]);

  const monthHeaders =
    preferences.weekStartsOn === 1
      ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
      : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

  const renderDockTasksBody = (draggable: boolean) => {
    if (tasksQuery.isLoading) {
      return (
        <div className="space-y-1.5">
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="h-9 w-5/6 rounded-lg" />
        </div>
      );
    }
    if (tasksQuery.isError) {
      return (
        <ErrorState
          compact
          title="Không tải được việc chưa xếp"
          description="Kiểm tra kết nối rồi thử lại."
          onRetry={() => void tasksQuery.refetch()}
        />
      );
    }
    if (unscheduledTasks.length === 0) {
      return (
        <p className="text-xs text-ink-muted py-2">
          Không có việc nào chưa xếp giờ.
        </p>
      );
    }
    if (draggable) {
      return (
        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
          {unscheduledTasks.slice(0, 12).map((t) => (
            <DraggableUnscheduledTask
              key={t.id}
              task={t}
              onQuickSchedule={handleQuickScheduleTask}
            />
          ))}
        </div>
      );
    }
    return (
      <div className="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
        {unscheduledTasks.slice(0, 15).map((t) => (
          <div
            key={t.id}
            className="rounded-lg border border-border bg-bg px-2.5 py-2 text-xs flex items-center justify-between gap-2"
          >
            <span className="truncate font-medium text-ink">{t.title}</span>
            <button
              type="button"
              onClick={() => handleQuickScheduleTask(t)}
              title={`Xếp vào ${formatDdMmVn(selectedDate)} 09:00–10:00`}
              className="shrink-0 min-h-11 sm:min-h-8 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary hover:border-accent hover:text-accent cursor-pointer"
            >
              + Xếp
            </button>
          </div>
        ))}
      </div>
    );
  };

  return (
    <DragDropProvider
      plugins={CALENDAR_DND_PLUGINS}
      sensors={CALENDAR_DND_SENSORS}
      onDragEnd={handleDragEnd}
    >
      <div className="space-y-4 sm:space-y-5">
        {/* Floating Glass Calendar Control Deck */}
        <section className="glass-panel rounded-[var(--radius-xl)] p-3.5 sm:p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 min-w-0">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl sm:text-3xl font-semibold tracking-tight text-ink truncate">
                  {rangeTitle}
                </h1>
                {rangeSummary && (
                  <span className="inline-flex items-center rounded-full border border-border bg-surface-2/80 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                    {rangeSummary.count} sự kiện
                    {rangeSummary.totalHours > 0
                      ? ` · ${formatNumberVi(rangeSummary.totalHours)} giờ đã xếp`
                      : ''}
                  </span>
                )}
              </div>
            </div>

            <div className="inline-flex items-center rounded-md border border-border bg-surface p-0.5 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => stepRange(-1)}
                aria-label="Khoảng trước"
                className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8"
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
                className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
            {(view === 'week' || view === 'day') && (
              <label className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 min-h-10 sm:h-9 text-xs font-medium text-ink-secondary cursor-pointer">
                <Switch
                  size="sm"
                  checked={showTemplateOnCalendar}
                  onCheckedChange={(v) => {
                    setUserToggledTemplate(true);
                    setShowTemplateOnCalendar(Boolean(v));
                  }}
                />
                <span>Khung mẫu</span>
              </label>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDockSheetOpen(true)}
              className="xl:hidden min-h-10 sm:h-9 bg-surface"
            >
              <ListTodo className="size-3.5 text-ink-muted" aria-hidden="true" />
              <span>Chưa xếp ({unscheduledTasks.length})</span>
            </Button>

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
                    'px-2 sm:px-2.5 min-h-11 sm:min-h-0 sm:h-8 rounded-[6px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                    view === mode
                      ? 'bg-surface text-ink shadow-[var(--shadow-sm)] font-semibold'
                      : 'text-ink-muted hover:text-ink'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Single Primary CTA in toolbar */}
            <Button size="sm" className="min-h-10 sm:h-9" onClick={() => openNewEvent()}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Sự kiện</span>
            </Button>
          </div>
        </section>

        {/* Thanh tạo lịch 1 dòng chống lười: gõ "mai 19h30 gym" + Enter hoặc bấm mẫu nhanh */}
        <section
          aria-label="Thêm nhanh sự kiện lịch"
          className="flex flex-col gap-2 sm:flex-row sm:items-center rounded-[var(--radius-lg)] border border-border bg-surface p-2.5"
        >
          <form onSubmit={handleQuickEventSubmit} className="flex flex-1 items-center gap-1.5 min-w-0">
            <Input
              aria-label="Gõ nhanh sự kiện lịch"
              value={quickEventText}
              onChange={(e) => setQuickEventText(e.target.value)}
              placeholder='Gõ nhanh lịch rồi Enter: "19h30 tập gym", "mai 14h stream", "thứ 6 9h họp"…'
              className="h-10 sm:h-9 bg-bg text-xs sm:text-sm"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={createEvent.isPending || !quickEventText.trim()}
              className="h-10 sm:h-9 shrink-0 px-3 border border-border"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Thêm</span>
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0" role="group" aria-label="Mẫu sự kiện nhanh">
            <button
              type="button"
              onClick={() =>
                openQuickPresetEvent({
                  title: 'Tập gym',
                  startMin: 18 * 60,
                  durationMin: 60,
                  color: 'sage',
                  category: 'workout',
                  locationMode: 'indoor',
                  formality: 'sporty'
                })
              }
              className="min-h-11 sm:min-h-7 px-2.5 rounded-md border border-border bg-bg text-[11px] font-medium text-ink-secondary hover:border-ev-sage-border hover:bg-ev-sage-bg/50 hover:text-ev-sage-fg cursor-pointer transition-colors"
            >
              + Gym 1g
            </button>
            <button
              type="button"
              onClick={() =>
                openQuickPresetEvent({
                  title: 'Stream tối',
                  startMin: 20 * 60,
                  durationMin: 120,
                  color: 'amber',
                  category: 'deep_work',
                  locationMode: 'indoor',
                  formality: 'casual'
                })
              }
              className="min-h-11 sm:min-h-7 px-2.5 rounded-md border border-border bg-bg text-[11px] font-medium text-ink-secondary hover:border-ev-amber-border hover:bg-ev-amber-bg/50 hover:text-ev-amber-fg cursor-pointer transition-colors"
            >
              + Stream 2g
            </button>
            <button
              type="button"
              onClick={() =>
                openQuickPresetEvent({
                  title: 'Tập trung sâu',
                  startMin: 9 * 60,
                  durationMin: 90,
                  color: 'cobalt',
                  category: 'deep_work',
                  locationMode: 'indoor',
                  formality: 'casual'
                })
              }
              className="min-h-11 sm:min-h-7 px-2.5 rounded-md border border-border bg-bg text-[11px] font-medium text-ink-secondary hover:border-ev-cobalt-border hover:bg-ev-cobalt-bg/50 hover:text-ev-cobalt-fg cursor-pointer transition-colors"
            >
              + Làm việc 1g30
            </button>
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
              {renderDockTasksBody(true)}
            </div>
          </aside>

          {/* Animated View Surface (10px horizontal slide) */}
          <div className="min-w-0">
            {calendarQuery.isError ? (
              <ErrorState
                title="Không tải được dữ liệu lịch"
                onRetry={() => void calendarQuery.refetch()}
              />
            ) : calendarQuery.isLoading ? (
              <CalendarViewSkeleton view={view} />
            ) : (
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
                      showTemplateSchedule={showTemplateOnCalendar}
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
                      onSelectDay={(d) => {
                        setSelectedDate(d);
                        changeView('day');
                      }}
                    />
                  )}

                  {view === 'month' && (
                    <div className="space-y-3">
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

                        {/* Mobile (< sm): compact dot grid selecting day for preview card below */}
                        <div className="grid grid-cols-7 sm:hidden">
                          {range.days.map((d) => {
                            const inMonth = d.slice(0, 7) === selectedDate.slice(0, 7);
                            const isToday = d === todayVn;
                            const isSelected = d === selectedDate;
                            const dayItems = items.filter((it) => itemSpansDay(it, d));
                            return (
                              <button
                                key={`m-${d}`}
                                type="button"
                                onClick={() => setSelectedDate(d)}
                                aria-pressed={isSelected}
                                aria-label={`Ngày ${formatDdMmVn(d)}, ${dayItems.length} sự kiện`}
                                className={cn(
                                  'min-h-13 p-1 border-b border-r border-border flex flex-col items-center justify-between gap-1 cursor-pointer transition-colors',
                                  !inMonth && 'bg-bg/50 opacity-55',
                                  isSelected && 'bg-accent-soft/45 ring-1 ring-inset ring-accent'
                                )}
                              >
                                <span
                                  className={cn(
                                    'font-mono text-xs tabular-nums size-6 rounded-full flex items-center justify-center',
                                    isToday
                                      ? 'bg-accent text-accent-fg font-semibold'
                                      : isSelected
                                        ? 'font-bold text-accent'
                                        : 'text-ink-secondary'
                                  )}
                                >
                                  {Number(d.slice(8, 10))}
                                </span>
                                <span className="flex items-center justify-center gap-0.5 min-h-2">
                                  {dayItems.slice(0, 3).map((ev) => {
                                    const meta = EVENT_COLOR_META[ev.color] ?? EVENT_COLOR_META.cobalt;
                                    return (
                                      <span
                                        key={`${ev.source}-${ev.id}`}
                                        className="size-1.5 rounded-full"
                                        style={{ backgroundColor: meta.dotVar }}
                                        aria-hidden="true"
                                      />
                                    );
                                  })}
                                  {dayItems.length > 3 && (
                                    <span className="text-[9px] font-mono leading-none text-ink-muted">
                                      +
                                    </span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Desktop (>= sm): rich multi-event cell grid */}
                        <div className="hidden sm:grid sm:grid-cols-7">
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
                                    const isDoneTask = ev.source === 'task' && ev.taskStatus === 'done';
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
                                          meta.border,
                                          isDoneTask && 'opacity-70'
                                        )}
                                      >
                                        {ev.isRecurring && (
                                          <Repeat className="size-2.5 shrink-0" aria-hidden="true" />
                                        )}
                                        {!ev.allDay && (
                                          <span className="font-mono text-[10px] shrink-0">
                                            {isContinuation ? '↪' : ev.startAt.slice(11, 16)}
                                          </span>
                                        )}
                                        <span className={cn('truncate', isDoneTask && 'line-through')}>
                                          {ev.title}
                                        </span>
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

                      {/* Mobile Month Day Preview Card (< sm) */}
                      <Card className="sm:hidden">
                        <CardContent className="p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-display text-base font-semibold text-ink truncate">
                                {WD_FULL[dayOfWeekVn(selectedDate)]}, {formatDdMmVn(selectedDate)}
                              </span>
                              {selectedDate === todayVn && <Badge>Hôm nay</Badge>}
                            </div>
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => openNewEvent(selectedDate, 9 * 60)}
                              className="min-h-11 sm:min-h-8 shrink-0"
                            >
                              <Plus className="size-3.5" aria-hidden="true" />
                              <span>Thêm</span>
                            </Button>
                          </div>

                          {selectedDayMonthItems.length === 0 ? (
                            <p className="text-xs text-ink-muted py-1">
                              Chưa có sự kiện nào trong ngày này.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {selectedDayMonthItems.map((ev) => {
                                const meta = EVENT_COLOR_META[ev.color] ?? EVENT_COLOR_META.cobalt;
                                const isTask = ev.source === 'task' && Boolean(ev.taskId);
                                const isDoneTask = isTask && ev.taskStatus === 'done';
                                return (
                                  <div
                                    key={`mp-${ev.source}-${ev.id}`}
                                    className={cn(
                                      'rounded-lg border border-l-[3px] px-3 py-2 flex items-center justify-between gap-2.5',
                                      meta.bg,
                                      meta.fg,
                                      meta.border,
                                      isDoneTask && 'opacity-75'
                                    )}
                                  >
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      {isTask && ev.taskId && (
                                        <Checkbox
                                          aria-label={`Hoàn thành việc ${ev.title}`}
                                          checked={isDoneTask}
                                          onCheckedChange={() =>
                                            handleToggleScheduledTask(ev.taskId!, isDoneTask)
                                          }
                                        />
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!ev.readonly && ev.source === 'planner') {
                                            openEditEvent(ev);
                                          } else {
                                            changeView('day');
                                          }
                                        }}
                                        className="min-w-0 flex-1 text-left cursor-pointer"
                                      >
                                        <span
                                          className={cn(
                                            'text-sm font-medium block truncate',
                                            isDoneTask && 'line-through'
                                          )}
                                        >
                                          {ev.title}
                                        </span>
                                      </button>
                                    </div>
                                    <span className="font-mono text-xs tabular-nums shrink-0">
                                      {formatAgendaEventTime(ev, selectedDate)}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </CardContent>
                      </Card>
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
                                  <Plus className="size-3.5" aria-hidden="true" />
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
                                    const isTask = ev.source === 'task' && Boolean(ev.taskId);
                                    const isDoneTask = isTask && ev.taskStatus === 'done';
                                    const canEdit = !ev.readonly && ev.source === 'planner';
                                    return (
                                      <div
                                        key={`${ev.source}-${ev.id}`}
                                        className={cn(
                                          'rounded-lg border border-l-[3px] px-3 py-2 flex items-start justify-between gap-3 transition-colors',
                                          meta.bg,
                                          meta.fg,
                                          meta.border,
                                          isDoneTask && 'opacity-75'
                                        )}
                                      >
                                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                          {isTask && ev.taskId && (
                                            <Checkbox
                                              className="mt-0.5 shrink-0"
                                              aria-label={`Hoàn thành việc ${ev.title}`}
                                              checked={isDoneTask}
                                              onCheckedChange={() =>
                                                handleToggleScheduledTask(ev.taskId!, isDoneTask)
                                              }
                                            />
                                          )}
                                          {canEdit ? (
                                            <button
                                              type="button"
                                              onClick={() => openEditEvent(ev)}
                                              className="min-w-0 flex-1 text-left cursor-pointer"
                                            >
                                              <div className="flex items-center gap-1.5">
                                                {ev.isRecurring && (
                                                  <Repeat className="size-3 shrink-0 opacity-80" aria-hidden="true" />
                                                )}
                                                <span className="text-sm font-medium truncate">
                                                  {ev.title}
                                                </span>
                                              </div>
                                              {ev.notes && (
                                                <p className="text-xs opacity-80 line-clamp-2 mt-0.5">
                                                  {ev.notes}
                                                </p>
                                              )}
                                            </button>
                                          ) : (
                                            <div className="min-w-0 flex-1">
                                              <div className="flex items-center gap-1.5">
                                                {ev.readonly && (
                                                  <Lock className="size-3 shrink-0" aria-hidden="true" />
                                                )}
                                                {ev.isRecurring && (
                                                  <Repeat className="size-3 shrink-0 opacity-80" aria-hidden="true" />
                                                )}
                                                <span
                                                  className={cn(
                                                    'text-sm font-medium truncate',
                                                    isDoneTask && 'line-through'
                                                  )}
                                                >
                                                  {ev.title}
                                                </span>
                                              </div>
                                              {ev.notes && (
                                                <p className="text-xs opacity-80 line-clamp-2 mt-0.5">
                                                  {ev.notes}
                                                </p>
                                              )}
                                              {ev.source === 'google' && (
                                                <span className="text-[11px] opacity-85">
                                                  Google · Chỉ đọc
                                                </span>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                        <span className="font-mono text-xs tabular-nums shrink-0 pt-0.5">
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
                        <EmptyState
                          icon={<CalendarDays className="size-5" />}
                          title="14 ngày tới đang khá thoáng"
                          description="Thêm sự kiện mới hoặc kéo việc từ danh sách Chưa xếp vào khung giờ."
                          action={
                            <Button size="sm" onClick={() => openNewEvent()}>
                              <Plus className="size-4" aria-hidden="true" />
                              <span>Tạo sự kiện đầu tiên</span>
                            </Button>
                          }
                        />
                      )}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </div>
      </div>

      {/* Tablet / Mobile Sheet for MiniCalendar & Unscheduled Tasks Dock (< xl) */}
      <Sheet open={dockSheetOpen} onOpenChange={setDockSheetOpen}>
        <SheetContent
          side="right"
          className="w-[min(340px,92vw)] bg-surface border-border p-0 flex flex-col overflow-hidden"
        >
          <SheetHeader className="border-b border-border pb-3">
            <SheetTitle className="font-display text-lg font-semibold text-ink">
              Lịch nhỏ &amp; Việc chưa xếp
            </SheetTitle>
            <SheetDescription className="text-xs text-ink-muted">
              Chọn nhanh ngày hoặc xếp việc vào {formatDdMmVn(selectedDate)} (09:00–10:00).
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <MiniCalendar
              selectedDateVn={selectedDate}
              todayVn={todayVn}
              weekStartsOn={preferences.weekStartsOn}
              onSelectDate={(d) => {
                setSelectedDate(d);
                if (view === 'month') changeView('day');
                setDockSheetOpen(false);
              }}
            />

            <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Chưa xếp giờ
                </h2>
                <span className="font-mono text-[11px] text-ink-muted">
                  {unscheduledTasks.length}
                </span>
              </div>
              {renderDockTasksBody(false)}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <EventDialog open={dialogOpen} onOpenChange={setDialogOpen} draft={draft} />
    </DragDropProvider>
  );
}
