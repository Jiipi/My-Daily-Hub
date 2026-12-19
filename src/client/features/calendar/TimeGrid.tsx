import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Circle, CloudRain, Lock, Pencil, Repeat, Sun, Trash2, Unlink } from 'lucide-react';
import {
  useDraggable,
  useDroppable,
  type DragPayload,
  type DropTargetData
} from '@/lib/dnd-adapter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/cn';
import { addDaysVn, getVnDateParts } from '../../../shared/date-vn';
import {
  addMinutesVnDateTime,
  computeDurationMinutesVn,
  layoutOverlappingBlocks,
  minutesToHHmm,
  parseLocalTimeMinutes,
  snapMinutes
} from '../../../shared/event-layout';
import { formatRecurrenceSummary } from '../../../shared/recurrence';
import {
  dayOfWeekVn,
  templatePlanOfDay,
  type TrackerState
} from '../../../shared/roadmap/logic';
import { WD_SHORT } from '../../../shared/roadmap/plan';
import type { UnifiedCalendarItem } from '../../../shared/types';
import { EVENT_COLOR_META } from './event-styles';

export const GRID_START_HOUR = 5;
export const GRID_END_HOUR = 24;
export const HOUR_HEIGHT_PX = 56; // 14px per 15-min snap step
const DAY_END_MIN = GRID_END_HOUR * 60;

function formatClock(hhmm: string, timeFormat: '24h' | '12h'): string {
  if (timeFormat === '24h') return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${mStr} ${suffix}`;
}

function parseTemplateTimeMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

interface DroppableSlotProps {
  dateVn: string;
  startMin: number;
  topPx: number;
  heightPx: number;
  onClickSlot: (dateVn: string, startMin: number) => void;
}

function DroppableTimeSlot({
  dateVn,
  startMin,
  topPx,
  heightPx,
  onClickSlot
}: DroppableSlotProps) {
  const { ref, isDropTarget } = useDroppable<DropTargetData>({
    id: `slot:${dateVn}:${startMin}`,
    data: { kind: 'time-slot', dateVn, startMin }
  });

  return (
    <button
      ref={ref}
      type="button"
      data-testid={`cal-slot-${dateVn}-${minutesToHHmm(startMin)}`}
      onClick={() => onClickSlot(dateVn, startMin)}
      aria-label={`Tạo sự kiện ngày ${dateVn} lúc ${minutesToHHmm(startMin)}`}
      style={{ top: `${topPx}px`, height: `${heightPx}px` }}
      className={cn(
        'absolute inset-x-0 text-left transition-colors duration-120 cursor-pointer',
        startMin % 60 === 0 ? 'border-t border-border/70' : 'border-t border-border/25',
        isDropTarget ? 'bg-accent-soft/80 ring-1 ring-inset ring-accent' : 'hover:bg-surface-2/40'
      )}
    />
  );
}

interface EventBlockProps {
  item: UnifiedCalendarItem;
  dayVn: string;
  isContinuation: boolean;
  isMultiDayView: boolean;
  dayStartMin: number;
  segmentStartMin: number;
  topPct: number;
  heightPct: number;
  column: number;
  columnCount: number;
  timeFormat: '24h' | '12h';
  onEditEvent: (item: UnifiedCalendarItem) => void;
  onDeleteEvent: (id: string, occurrenceDate?: string) => void;
  onToggleTask: (taskId: string, done: boolean) => void;
  onUnscheduleTask: (taskId: string) => void;
  onResizeDuration: (item: UnifiedCalendarItem, nextDurationMin: number) => void;
  onSelectDay?: (dateVn: string) => void;
}

interface EventCardInnerProps extends EventBlockProps {
  containerRef?: (el: Element | null) => void;
  handleRef?: (el: Element | null) => void;
  isDragging?: boolean;
}

function CalendarEventCardInner({
  item,
  dayVn,
  isContinuation,
  isMultiDayView,
  dayStartMin,
  segmentStartMin,
  topPct,
  heightPct,
  column,
  columnCount,
  timeFormat,
  onEditEvent,
  onDeleteEvent,
  onToggleTask,
  onUnscheduleTask,
  onResizeDuration,
  containerRef,
  handleRef,
  isDragging = false
}: EventCardInnerProps) {
  const baseDurationMin = computeDurationMinutesVn(item.startAt, item.endAt, 15);
  const startDateVn = item.startAt.slice(0, 10);

  const [resizingDurationMin, setResizingDurationMin] = useState<number | null>(null);
  const startYRef = useRef(0);
  const baseDurationRef = useRef(baseDurationMin);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    };
  }, []);

  const handleResizePointerDown = (e: React.PointerEvent) => {
    if (item.readonly || isContinuation) return;
    e.stopPropagation();
    e.preventDefault();
    resizeCleanupRef.current?.();
    startYRef.current = e.clientY;
    baseDurationRef.current = baseDurationMin;
    setResizingDurationMin(baseDurationMin);

    const onMove = (ev: PointerEvent) => {
      const deltaPx = ev.clientY - startYRef.current;
      const deltaMin = snapMinutes((deltaPx / HOUR_HEIGHT_PX) * 60, 15);
      const nextDuration = Math.max(15, Math.min(24 * 60, baseDurationRef.current + deltaMin));
      setResizingDurationMin(nextDuration);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      resizeCleanupRef.current = null;
    };

    const onUp = (ev: PointerEvent) => {
      cleanup();
      const deltaPx = ev.clientY - startYRef.current;
      const deltaMin = snapMinutes((deltaPx / HOUR_HEIGHT_PX) * 60, 15);
      const finalDuration = Math.max(15, Math.min(24 * 60, baseDurationRef.current + deltaMin));
      setResizingDurationMin(null);
      // Only mutate if user actually moved at least one 15-min step
      if (finalDuration !== baseDurationRef.current) {
        onResizeDuration(item, finalDuration);
      }
    };

    const onCancel = () => {
      cleanup();
      setResizingDurationMin(null);
    };

    resizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const activeDurationMin = resizingDurationMin ?? baseDurationMin;
  const previewEndAt =
    resizingDurationMin !== null
      ? addMinutesVnDateTime(item.startAt, resizingDurationMin)
      : item.endAt;
  const previewCrossesDay = previewEndAt.slice(0, 10) > dayVn;

  const effectiveHeightPct = useMemo(() => {
    if (resizingDurationMin === null) return heightPct;
    const clampedStart = Math.max(dayStartMin, segmentStartMin);
    const previewSegEnd = previewCrossesDay
      ? DAY_END_MIN
      : Math.max(clampedStart + 15, parseLocalTimeMinutes(previewEndAt));
    return Math.max(
      2.1,
      ((Math.min(DAY_END_MIN, previewSegEnd) - clampedStart) / (DAY_END_MIN - dayStartMin)) * 100
    );
  }, [resizingDurationMin, heightPct, dayStartMin, segmentStartMin, previewCrossesDay, previewEndAt]);

  const meta = EVENT_COLOR_META[item.color] ?? EVENT_COLOR_META.cobalt;

  // Cascading stack in Week view so overlapping cards stay >= 58-66% wide and titles stay readable
  const isCascadingOverlap = isMultiDayView && columnCount >= 2;
  const widthPct = isCascadingOverlap
    ? columnCount === 2
      ? 68
      : Math.max(58, Math.round(100 / columnCount))
    : 100 / columnCount;
  const leftPct = isCascadingOverlap
    ? column * ((100 - widthPct) / Math.max(1, columnCount - 1))
    : column * widthPct;

  const isDoneTask = item.source === 'task' && item.taskStatus === 'done';

  const startStr = formatClock(item.startAt.slice(11, 16), timeFormat);
  const endStr = formatClock(previewEndAt.slice(11, 16), timeFormat);
  const overnightSuffix = previewEndAt.slice(0, 10) > startDateVn ? ' (+1)' : '';
  const timeRangeLabel = `${startStr}–${endStr}${overnightSuffix}`;

  return (
    <div
      ref={containerRef}
      data-testid={isContinuation ? `cal-event-cont-${item.id}` : `cal-event-${item.id}`}
      style={{
        top: `${topPct}%`,
        height: `${effectiveHeightPct}%`,
        left: `calc(${leftPct}% + 2px)`,
        width: `calc(${widthPct}% - 4px)`,
        zIndex: 10 + column
      }}
      className={cn(
        'absolute rounded-md border border-l-[3px] select-none transition-opacity duration-120 hover:!z-30 focus-within:!z-30',
        isCascadingOverlap && 'shadow-[var(--shadow-sm)]',
        meta.bg,
        meta.fg,
        meta.border,
        isDragging && 'opacity-45 ring-2 ring-accent'
      )}
    >
      <Popover>
        <PopoverTrigger
          render={
            <button
              ref={handleRef}
              type="button"
              title={`${item.title} (${timeRangeLabel})`}
              className={cn(
                'w-full h-full text-left flex flex-col justify-start overflow-hidden rounded-md',
                isCascadingOverlap ? 'px-1.5 py-0.5' : 'px-2 py-1',
                item.readonly || isContinuation
                  ? 'cursor-pointer'
                  : 'cursor-grab active:cursor-grabbing'
              )}
            >
              <div className="flex items-center gap-1 min-w-0 w-full">
                {item.readonly && <Lock className="size-3 shrink-0" aria-hidden="true" />}
                {item.isRecurring && <Repeat className="size-3 shrink-0 opacity-80" aria-hidden="true" />}
                <span className={cn('text-xs font-semibold truncate', isDoneTask && 'line-through')}>
                  {item.title}
                </span>
              </div>
              <span className="text-xs font-mono tabular-nums truncate">
                {timeRangeLabel}
              </span>
            </button>
          }
        />

        <PopoverContent className="w-72 space-y-3" side="right" align="start">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="outline" className="text-xs">
                {item.source === 'google'
                  ? 'Google · Chỉ đọc'
                  : item.source === 'task'
                    ? 'Việc đã xếp lịch'
                    : item.isRecurring
                      ? 'Sự kiện lặp'
                      : 'Sự kiện lịch'}
              </Badge>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                {startDateVn}
              </span>
            </div>
            <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
            <p className="text-xs font-mono tabular-nums text-ink-secondary">
              {startStr} – {endStr}
              {overnightSuffix} · {activeDurationMin} phút
            </p>
            {item.isRecurring && item.recurrenceDays && item.recurrenceDays.length > 0 && (
              <p className="text-xs text-accent flex items-center gap-1">
                <Repeat className="size-3 shrink-0" aria-hidden="true" />
                <span>{formatRecurrenceSummary(item.recurrenceDays, item.recurrenceUntil)}</span>
              </p>
            )}
            {item.notes && <p className="text-xs text-ink-muted pt-1">{item.notes}</p>}
          </div>

          {item.source === 'planner' && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border">
              <Button size="sm" variant="outline" className="flex-1" onClick={() => onEditEvent(item)}>
                <Pencil className="size-3.5" />
                <span>{item.isRecurring ? 'Sửa chuỗi' : 'Sửa'}</span>
              </Button>
              {item.isRecurring && item.occurrenceDateVn && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    onDeleteEvent(item.masterEventId ?? item.id, item.occurrenceDateVn)
                  }
                  aria-label={`Bỏ buổi ${item.title}`}
                  className="text-xs"
                >
                  <span>Bỏ buổi này</span>
                </Button>
              )}
              <Button
                size="sm"
                variant="destructive"
                onClick={() => onDeleteEvent(item.masterEventId ?? item.id)}
                aria-label={
                  item.isRecurring
                    ? `Xoá cả chuỗi lặp ${item.title}`
                    : `Xoá sự kiện ${item.title}`
                }
                title={item.isRecurring ? 'Xoá cả chuỗi lặp' : 'Xoá sự kiện'}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          )}

          {item.source === 'task' && item.taskId && (
            <div className="flex items-center gap-2 pt-1 border-t border-border">
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                onClick={() => onToggleTask(item.taskId!, item.taskStatus !== 'done')}
              >
                {item.taskStatus === 'done' ? (
                  <CheckCircle2 className="size-3.5 text-status-success" />
                ) : (
                  <Circle className="size-3.5" />
                )}
                <span>{item.taskStatus === 'done' ? 'Đánh dấu chưa xong' : 'Hoàn thành'}</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onUnscheduleTask(item.taskId!)}
                aria-label="Gỡ khỏi lịch"
                title="Gỡ khỏi lịch"
              >
                <Unlink className="size-3.5" />
              </Button>
            </div>
          )}

          {item.source === 'google' && (
            <p className="text-xs text-ink-muted border-t border-border pt-2">
              Đồng bộ một chiều từ Google Calendar (chỉ đọc).
            </p>
          )}
        </PopoverContent>
      </Popover>

      {/* Bottom resize handle (15-min steps, supports keyboard ArrowUp/ArrowDown & crossing midnight cleanly) */}
      {!item.readonly && !isContinuation && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-valuemin={15}
          aria-valuemax={24 * 60}
          aria-valuenow={resizingDurationMin ?? baseDurationMin}
          aria-label={`Đổi thời lượng ${item.title} (dùng phím mũi tên Lên/Xuống ±15 phút)`}
          data-testid={`cal-resize-${item.id}`}
          onPointerDown={handleResizePointerDown}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              e.stopPropagation();
              const curDur = computeDurationMinutesVn(item.startAt, item.endAt, 15);
              const delta = e.key === 'ArrowDown' ? 15 : -15;
              const nextDur = Math.max(15, Math.min(24 * 60, curDur + delta));
              if (nextDur !== curDur) {
                onResizeDuration(item, nextDur);
              }
            }
          }}
          className="absolute inset-x-1 bottom-0 h-2.5 cursor-ns-resize touch-none flex items-center justify-center group focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="h-0.5 w-6 rounded-full bg-current opacity-25 group-hover:opacity-75 transition-opacity" />
        </div>
      )}
    </div>
  );
}

function DraggableCalendarEventBlock(props: EventBlockProps) {
  const { item } = props;
  const durationMin = computeDurationMinutesVn(item.startAt, item.endAt, 15);
  const dateVn = item.startAt.slice(0, 10);

  const { ref, handleRef, isDragging } = useDraggable<DragPayload>({
    id: `cal-item:${item.source}:${item.id}`,
    data: {
      kind: 'calendar-event',
      id: item.id,
      durationMin,
      sourceDateVn: dateVn,
      title: item.title,
      source: item.source,
      taskId: item.taskId
    }
  });

  return (
    <CalendarEventCardInner
      {...props}
      containerRef={ref}
      handleRef={handleRef}
      isDragging={isDragging}
    />
  );
}

function CalendarEventBlock(props: EventBlockProps) {
  if (props.item.readonly || props.isContinuation) {
    return <CalendarEventCardInner {...props} />;
  }
  return <DraggableCalendarEventBlock {...props} />;
}

interface TimeGridProps {
  days: string[];
  todayVn: string;
  scrollToNowNonce?: number;
  items: UnifiedCalendarItem[];
  trackerState: TrackerState;
  showTemplateSchedule: boolean;
  deepWorkWindow?: string;
  todayWeatherSummary?: {
    tempMaxC: number;
    maxRainProbPct: number;
    peakRainHour?: string;
  } | null;
  timeFormat: '24h' | '12h';
  onClickSlot: (dateVn: string, startMin: number) => void;
  onEditEvent: (item: UnifiedCalendarItem) => void;
  onDeleteEvent: (id: string, occurrenceDate?: string) => void;
  onToggleTask: (taskId: string, done: boolean) => void;
  onUnscheduleTask: (taskId: string) => void;
  onResizeDuration: (item: UnifiedCalendarItem, nextDurationMin: number) => void;
  onSelectDay?: (dateVn: string) => void;
}

interface DaySegmentBlock {
  id: string;
  item: UnifiedCalendarItem;
  startMin: number;
  endMin: number;
  isContinuation: boolean;
}

export function TimeGrid({
  days,
  todayVn,
  scrollToNowNonce = 0,
  items,
  trackerState,
  showTemplateSchedule,
  deepWorkWindow,
  todayWeatherSummary,
  timeFormat,
  onClickSlot,
  onEditEvent,
  onDeleteEvent,
  onToggleTask,
  onUnscheduleTask,
  onResizeDuration,
  onSelectDay
}: TimeGridProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [nowMinutes, setNowMinutes] = useState(() => {
    const vn = getVnDateParts();
    return vn.hour * 60 + vn.minute;
  });

  useEffect(() => {
    const tick = () => {
      const vn = getVnDateParts();
      setNowMinutes(vn.hour * 60 + vn.minute);
    };
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Tự động mở rộng lưới về 00:00 khi có sự kiện thực sự bắt đầu lúc rạng sáng (00:00–04:59)
  const effectiveStartHour = useMemo(() => {
    const daySet = new Set(days);
    for (const it of items) {
      if (it.allDay) continue;
      const startDate = it.startAt.slice(0, 10);
      if (!daySet.has(startDate)) continue;
      const sMin = parseLocalTimeMinutes(it.startAt);
      if (sMin < GRID_START_HOUR * 60) {
        return 0;
      }
    }
    return GRID_START_HOUR;
  }, [days, items]);

  const dayStartMin = effectiveStartHour * 60;
  const totalHours = GRID_END_HOUR - effectiveStartHour;
  const totalHeightPx = totalHours * HOUR_HEIGHT_PX;

  // Tự cuộn lưới giờ tới khung giờ hiện tại (hoặc 07:30 nếu xem ngày khác) khi mở lưới hoặc bấm "Hôm nay"
  const includesToday = days.includes(todayVn);
  const viewSignature = `${days.length}:${includesToday ? 'today' : days[0] ?? ''}:${effectiveStartHour}:${scrollToNowNonce}`;
  const lastScrolledSigRef = useRef<string>('');
  useEffect(() => {
    if (lastScrolledSigRef.current === viewSignature) return;
    lastScrolledSigRef.current = viewSignature;
    const el = scrollContainerRef.current;
    if (!el) return;
    const vn = getVnDateParts();
    const curMin = vn.hour * 60 + vn.minute;
    const targetMin = includesToday
      ? Math.max(dayStartMin, Math.min(DAY_END_MIN - 180, curMin - 90))
      : 7 * 60 + 30;
    const targetPx = ((targetMin - dayStartMin) / 60) * HOUR_HEIGHT_PX;
    el.scrollTop = Math.max(0, Math.round(targetPx));
  }, [viewSignature, includesToday, dayStartMin]);

  const allDayItemsByDay = useMemo(() => {
    const map: Record<string, UnifiedCalendarItem[]> = {};
    for (const d of days) map[d] = [];
    for (const item of items) {
      if (!item.allDay) continue;
      const startD = item.startAt.slice(0, 10);
      const endD = item.endAt.slice(0, 10);
      for (const d of days) {
        if (d >= startD && d <= endD) map[d].push(item);
      }
    }
    return map;
  }, [days, items]);

  const hasAnyAllDay = useMemo(
    () => days.some((d) => (allDayItemsByDay[d]?.length ?? 0) > 0),
    [days, allDayItemsByDay]
  );

  const positionedByDay = useMemo(() => {
    const map: Record<string, ReturnType<typeof layoutOverlappingBlocks<DaySegmentBlock>>> = {};
    for (const d of days) {
      const nextD = addDaysVn(d, 1);
      const dayStartIso = `${d}T00:00`;
      const nextDayStartIso = `${nextD}T00:00`;
      const dayItems: DaySegmentBlock[] = [];

      for (const it of items) {
        if (it.allDay) continue;
        if (it.startAt >= nextDayStartIso || it.endAt <= dayStartIso) continue;

        const startsOnEarlierDay = it.startAt.slice(0, 10) < d;
        const endsOnLaterDay = it.endAt >= nextDayStartIso;

        const sMin = startsOnEarlierDay ? 0 : parseLocalTimeMinutes(it.startAt);
        const eMin = endsOnLaterDay ? DAY_END_MIN : parseLocalTimeMinutes(it.endAt);

        // If a continuation segment finishes before the visible grid start (e.g. 23:30->00:30),
        // it is already shown on the starting evening column with its full "23:30–00:30 (+1)" label.
        if (startsOnEarlierDay && eMin <= dayStartMin) continue;

        dayItems.push({
          id: startsOnEarlierDay ? `${it.id}::cont` : it.id,
          item: it,
          startMin: sMin,
          endMin: Math.max(sMin + 15, eMin),
          isContinuation: startsOnEarlierDay
        });
      }

      map[d] = layoutOverlappingBlocks(dayItems, dayStartMin, DAY_END_MIN);
    }
    return map;
  }, [days, items, dayStartMin]);

  const nowTopPct =
    nowMinutes >= dayStartMin && nowMinutes <= DAY_END_MIN
      ? ((nowMinutes - dayStartMin) / (DAY_END_MIN - dayStartMin)) * 100
      : null;

  // 30-min visual drop slots (also accepts 15-min resize; 30-min cells keep DOM lightweight)
  const slotStarts = useMemo(() => {
    const arr: number[] = [];
    for (let m = dayStartMin; m < DAY_END_MIN; m += 30) {
      arr.push(m);
    }
    return arr;
  }, [dayStartMin]);

  const hours = useMemo(
    () => Array.from({ length: totalHours }, (_, i) => effectiveStartHour + i),
    [totalHours, effectiveStartHour]
  );

  const isMultiDayView = days.length > 1;
  const needsHorizontalMinWidth = days.length > 3;

  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface overflow-hidden">
      <div
        ref={scrollContainerRef}
        data-testid="calendar-timegrid-scroll"
        className="overflow-x-auto overflow-y-auto max-h-[calc(100dvh-14.5rem)] min-h-[460px] w-full [--cal-gutter:46px] sm:[--cal-gutter:56px]"
      >
        <div className={cn(needsHorizontalMinWidth && 'min-w-[680px]')}>
          {/* Day column headers (sticky while scrolling hours) */}
          <div
            className="sticky top-0 z-25 grid border-b border-border bg-surface-2/95 backdrop-blur-xs"
            style={{ gridTemplateColumns: `var(--cal-gutter) repeat(${days.length}, minmax(0, 1fr))` }}
          >
            <div className="h-12 border-r border-border flex items-center justify-center text-xs font-mono text-ink-muted">
              GMT+7
            </div>
            {days.map((d) => {
              const dow = dayOfWeekVn(d);
              const isToday = d === todayVn;
              const dateLabel = `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
              const canJumpDay = Boolean(onSelectDay && days.length > 1);
              if (canJumpDay) {
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onSelectDay?.(d)}
                    aria-label={`Xem chế độ Ngày cho ${WD_SHORT[dow]} ${dateLabel}`}
                    className={cn(
                      'h-12 px-1.5 sm:px-2 flex flex-col items-center justify-center border-r last:border-r-0 border-border transition-colors cursor-pointer hover:bg-surface-2',
                      isToday && 'bg-accent-soft/45 hover:bg-accent-soft/65'
                    )}
                  >
                    <span className="text-xs font-medium text-ink-muted">{WD_SHORT[dow]}</span>
                    <div className="flex items-center gap-1">
                      <span
                        className={cn(
                          'font-mono text-sm tabular-nums leading-tight',
                          isToday ? 'font-bold text-accent' : 'font-semibold text-ink'
                        )}
                      >
                        {dateLabel}
                      </span>
                      {isToday && todayWeatherSummary && (
                        <span
                          title={
                            todayWeatherSummary.peakRainHour
                              ? `Mưa ${todayWeatherSummary.maxRainProbPct}% lúc ${todayWeatherSummary.peakRainHour}`
                              : `Tối đa ${Math.round(todayWeatherSummary.tempMaxC)}°C · Mưa ${todayWeatherSummary.maxRainProbPct}%`
                          }
                          className={cn(
                            'hidden sm:inline-flex items-center gap-0.5 rounded px-1 py-px font-mono text-[11px] tabular-nums leading-none',
                            todayWeatherSummary.maxRainProbPct >= 60
                              ? 'bg-status-warning-soft text-status-warning-fg'
                              : 'bg-surface text-ink-secondary'
                          )}
                        >
                          {todayWeatherSummary.maxRainProbPct >= 60 ? (
                            <CloudRain className="size-2.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Sun className="size-2.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {todayWeatherSummary.maxRainProbPct >= 60
                              ? `${todayWeatherSummary.maxRainProbPct}%`
                              : `${Math.round(todayWeatherSummary.tempMaxC)}°`}
                          </span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              }
              return (
                <div
                  key={d}
                  className={cn(
                    'h-12 px-1.5 sm:px-2 flex flex-col items-center justify-center border-r last:border-r-0 border-border',
                    isToday && 'bg-accent-soft/45'
                  )}
                >
                  <span className="text-xs font-medium text-ink-muted">{WD_SHORT[dow]}</span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'font-mono text-sm tabular-nums leading-tight',
                        isToday ? 'font-bold text-accent' : 'font-semibold text-ink'
                      )}
                    >
                      {dateLabel}
                    </span>
                    {isToday && todayWeatherSummary && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs tabular-nums leading-none',
                          todayWeatherSummary.maxRainProbPct >= 60
                            ? 'bg-status-warning-soft text-status-warning-fg'
                            : 'bg-surface text-ink-secondary'
                        )}
                      >
                        {todayWeatherSummary.maxRainProbPct >= 60 ? (
                          <CloudRain className="size-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <Sun className="size-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {Math.round(todayWeatherSummary.tempMaxC)}° · Mưa{' '}
                          {todayWeatherSummary.maxRainProbPct}%
                          {todayWeatherSummary.peakRainHour ? ` (${todayWeatherSummary.peakRainHour})` : ''}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* All-day row */}
          {hasAnyAllDay && (
            <div
              className="grid border-b border-border bg-surface"
              style={{ gridTemplateColumns: `var(--cal-gutter) repeat(${days.length}, minmax(0, 1fr))` }}
            >
              <div className="px-1 py-1.5 border-r border-border text-xs font-mono text-ink-muted text-center">
                Cả ngày
              </div>
              {days.map((d) => (
                <div
                  key={d}
                  className="p-1 space-y-1 border-r last:border-r-0 border-border min-h-8"
                >
                  {allDayItemsByDay[d]?.map((ev) => {
                    const meta = EVENT_COLOR_META[ev.color] ?? EVENT_COLOR_META.cobalt;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => !ev.readonly && onEditEvent(ev)}
                        className={cn(
                          'w-full text-left truncate rounded px-1.5 py-0.5 text-xs font-medium border cursor-pointer inline-flex items-center gap-1',
                          meta.bg,
                          meta.fg,
                          meta.border
                        )}
                      >
                        {ev.isRecurring && <Repeat className="size-2.5 shrink-0" aria-hidden="true" />}
                        <span className="truncate">{ev.title}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {/* Full-height time grid inside scroll container */}
          <div
            className="grid relative"
            style={{
              gridTemplateColumns: `var(--cal-gutter) repeat(${days.length}, minmax(0, 1fr))`,
              height: `${totalHeightPx}px`
            }}
          >
            {/* Hour gutter */}
            <div className="relative border-r border-border bg-bg/40">
              {hours.map((h, idx) => (
                <div
                  key={h}
                  style={{ top: `${idx * HOUR_HEIGHT_PX}px`, height: `${HOUR_HEIGHT_PX}px` }}
                  className="absolute inset-x-0 pr-2 text-right"
                >
                  <span className="text-xs font-mono tabular-nums text-ink-muted -translate-y-2 inline-block">
                    {formatClock(`${String(h).padStart(2, '0')}:00`, timeFormat)}
                  </span>
                </div>
              ))}
            </div>

            {/* Day columns */}
            {days.map((d) => {
              const templates = showTemplateSchedule
                ? templatePlanOfDay(trackerState, d, deepWorkWindow)
                : [];
              const dayPositioned = positionedByDay[d] ?? [];
              const isToday = d === todayVn;

              return (
                <div
                  key={d}
                  className={cn(
                    'relative border-r last:border-r-0 border-border',
                    isToday && 'bg-accent-soft/10'
                  )}
                >
                  {/* Droppable 30-min slots */}
                  {slotStarts.map((m) => {
                    const topPx = ((m - dayStartMin) / 60) * HOUR_HEIGHT_PX;
                    return (
                      <DroppableTimeSlot
                        key={m}
                        dateVn={d}
                        startMin={m}
                        topPx={topPx}
                        heightPx={HOUR_HEIGHT_PX / 2}
                        onClickSlot={onClickSlot}
                      />
                    );
                  })}

                  {/* Template schedule background overlay */}
                  {templates.map((blk, i) => {
                    if (!blk.e) return null;
                    const sMin = parseTemplateTimeMin(blk.t);
                    const eMin = parseTemplateTimeMin(blk.e);
                    if (eMin <= dayStartMin || sMin >= DAY_END_MIN) return null;
                    const topPct =
                      ((Math.max(sMin, dayStartMin) - dayStartMin) /
                        (DAY_END_MIN - dayStartMin)) *
                      100;
                    const heightPct =
                      ((Math.min(eMin, DAY_END_MIN) - Math.max(sMin, dayStartMin)) /
                        (DAY_END_MIN - dayStartMin)) *
                      100;
                    const isShort = eMin - sMin <= 20;
                    const hasHardConflict =
                      Boolean(blk.hard) &&
                      dayPositioned.some((pos) => pos.item.startMin < eMin && pos.item.endMin > sMin);
                    return (
                      <div
                        key={`${d}-tpl-${i}`}
                        aria-hidden="true"
                        style={{ top: `${topPct}%`, height: `${heightPct}%` }}
                        className={cn(
                          'pointer-events-none absolute inset-x-1 rounded-md border border-dashed px-1.5 overflow-hidden',
                          hasHardConflict
                            ? 'border-status-warning/65 bg-status-warning-soft/35'
                            : 'border-border-strong/55 bg-surface-2/45',
                          isShort ? 'py-0 flex items-center' : 'py-0.5'
                        )}
                      >
                        <span
                          className={cn(
                            'font-medium truncate block',
                            hasHardConflict ? 'text-status-warning-fg' : 'text-ink-muted',
                            isShort ? 'text-xs leading-none' : 'text-xs'
                          )}
                        >
                          {blk.l}
                          {blk.hard ? (hasHardConflict ? ' · trùng lịch' : ' · cố định') : ''}
                        </span>
                      </div>
                    );
                  })}

                  {/* Real events & scheduled tasks */}
                  {dayPositioned.map((pos) => {
                    const seg = pos.item;
                    return (
                      <CalendarEventBlock
                        key={`${seg.item.source}-${seg.id}`}
                        item={seg.item}
                        dayVn={d}
                        isContinuation={seg.isContinuation}
                        isMultiDayView={isMultiDayView}
                        dayStartMin={dayStartMin}
                        segmentStartMin={seg.startMin}
                        topPct={pos.topPct}
                        heightPct={pos.heightPct}
                        column={pos.column}
                        columnCount={pos.columnCount}
                        timeFormat={timeFormat}
                        onEditEvent={onEditEvent}
                        onDeleteEvent={onDeleteEvent}
                        onToggleTask={onToggleTask}
                        onUnscheduleTask={onUnscheduleTask}
                        onResizeDuration={onResizeDuration}
                      />
                    );
                  })}

                  {/* Live current-time cobalt line */}
                  {isToday && nowTopPct !== null && (
                    <div
                      data-testid="current-time-line"
                      style={{ top: `${nowTopPct}%` }}
                      className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                    >
                      <span className="size-2 rounded-full bg-accent -ml-1 shrink-0" />
                      <span className="h-[2px] flex-1 bg-accent" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
