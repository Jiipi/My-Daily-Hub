import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Circle, Lock, Pencil, Trash2, Unlink } from 'lucide-react';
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
import { getVnDateParts } from '../../../shared/date-vn';
import {
  layoutOverlappingBlocks,
  minutesToHHmm,
  parseLocalTimeMinutes,
  snapMinutes
} from '../../../shared/event-layout';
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
const DAY_START_MIN = GRID_START_HOUR * 60;
const DAY_END_MIN = GRID_END_HOUR * 60;
const TOTAL_HOURS = GRID_END_HOUR - GRID_START_HOUR;
const TOTAL_HEIGHT_PX = TOTAL_HOURS * HOUR_HEIGHT_PX;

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
  topPct: number;
  heightPct: number;
  column: number;
  columnCount: number;
  timeFormat: '24h' | '12h';
  onEditEvent: (item: UnifiedCalendarItem) => void;
  onDeleteEvent: (id: string) => void;
  onToggleTask: (taskId: string, done: boolean) => void;
  onUnscheduleTask: (taskId: string) => void;
  onResizeEnd: (item: UnifiedCalendarItem, nextEndMin: number) => void;
}

interface EventCardInnerProps extends EventBlockProps {
  containerRef?: (el: Element | null) => void;
  handleRef?: (el: Element | null) => void;
  isDragging?: boolean;
}

function CalendarEventCardInner({
  item,
  topPct,
  heightPct,
  column,
  columnCount,
  timeFormat,
  onEditEvent,
  onDeleteEvent,
  onToggleTask,
  onUnscheduleTask,
  onResizeEnd,
  containerRef,
  handleRef,
  isDragging = false
}: EventCardInnerProps) {
  const startMin = parseLocalTimeMinutes(item.startAt);
  const crossesMidnight = item.endAt.slice(0, 10) > item.startAt.slice(0, 10);
  const rawEndMin = crossesMidnight ? DAY_END_MIN : parseLocalTimeMinutes(item.endAt);
  const endMin = Math.max(startMin + 15, rawEndMin);
  const dateVn = item.startAt.slice(0, 10);

  const [resizingEndMin, setResizingEndMin] = useState<number | null>(null);
  const startYRef = useRef(0);
  const baseEndRef = useRef(endMin);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    };
  }, []);

  const handleResizePointerDown = (e: React.PointerEvent) => {
    if (item.readonly) return;
    e.stopPropagation();
    e.preventDefault();
    resizeCleanupRef.current?.();
    startYRef.current = e.clientY;
    baseEndRef.current = endMin;
    setResizingEndMin(endMin);

    const onMove = (ev: PointerEvent) => {
      const deltaPx = ev.clientY - startYRef.current;
      const deltaMin = snapMinutes((deltaPx / HOUR_HEIGHT_PX) * 60, 15);
      const candidate = Math.max(startMin + 15, Math.min(DAY_END_MIN - 1, baseEndRef.current + deltaMin));
      setResizingEndMin(candidate);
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
      const finalEnd = Math.max(startMin + 15, Math.min(DAY_END_MIN - 1, baseEndRef.current + deltaMin));
      setResizingEndMin(null);
      if (finalEnd !== endMin) {
        onResizeEnd(item, finalEnd);
      }
    };

    const onCancel = () => {
      cleanup();
      setResizingEndMin(null);
    };

    resizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const effectiveEnd = resizingEndMin ?? endMin;
  const effectiveHeightPct =
    resizingEndMin !== null
      ? Math.max(2.1, ((effectiveEnd - startMin) / (DAY_END_MIN - DAY_START_MIN)) * 100)
      : heightPct;

  const meta = EVENT_COLOR_META[item.color] ?? EVENT_COLOR_META.cobalt;
  const widthPct = 100 / columnCount;
  const leftPct = column * widthPct;
  const isDoneTask = item.source === 'task' && item.taskStatus === 'done';

  const startStr = formatClock(minutesToHHmm(startMin), timeFormat);
  const endStr = formatClock(minutesToHHmm(effectiveEnd), timeFormat);

  return (
    <div
      ref={containerRef}
      data-testid={`cal-event-${item.id}`}
      style={{
        top: `${topPct}%`,
        height: `${effectiveHeightPct}%`,
        left: `calc(${leftPct}% + 2px)`,
        width: `calc(${widthPct}% - 4px)`
      }}
      className={cn(
        'absolute z-10 rounded-md border border-l-[3px] select-none transition-opacity duration-120',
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
              className={cn(
                'w-full h-full px-2 py-1 text-left flex flex-col justify-start overflow-hidden rounded-md',
                item.readonly ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing touch-none'
              )}
            >
              <div className="flex items-center gap-1 min-w-0 w-full">
                {item.readonly && <Lock className="size-3 shrink-0" aria-hidden="true" />}
                <span className={cn('text-xs font-semibold truncate', isDoneTask && 'line-through')}>
                  {item.title}
                </span>
              </div>
              <span className="text-[10px] font-mono tabular-nums truncate">
                {startStr}–{endStr}
              </span>
            </button>
          }
        />

        <PopoverContent className="w-72 space-y-3" side="right" align="start">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="outline" className="text-[10px]">
                {item.source === 'google'
                  ? 'Google · Chỉ đọc'
                  : item.source === 'task'
                    ? 'Việc đã xếp lịch'
                    : 'Sự kiện lịch'}
              </Badge>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                {dateVn}
              </span>
            </div>
            <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
            <p className="text-xs font-mono tabular-nums text-ink-secondary">
              {startStr} – {endStr}
            </p>
            {item.notes && <p className="text-xs text-ink-muted pt-1">{item.notes}</p>}
          </div>

          {item.source === 'planner' && (
            <div className="flex items-center gap-2 pt-1 border-t border-border">
              <Button size="sm" variant="outline" className="flex-1" onClick={() => onEditEvent(item)}>
                <Pencil className="size-3.5" />
                <span>Sửa</span>
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => onDeleteEvent(item.id)}
                aria-label={`Xóa sự kiện ${item.title}`}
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
            <p className="text-[11px] text-ink-muted border-t border-border pt-2">
              Đồng bộ một chiều từ Google Calendar (chỉ đọc).
            </p>
          )}
        </PopoverContent>
      </Popover>

      {/* Bottom resize handle (15-min steps) */}
      {!item.readonly && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={`Kéo đổi thời lượng ${item.title}`}
          data-testid={`cal-resize-${item.id}`}
          onPointerDown={handleResizePointerDown}
          className="absolute inset-x-1 bottom-0 h-2 cursor-ns-resize flex items-center justify-center group"
        >
          <span className="h-0.5 w-6 rounded-full bg-current opacity-25 group-hover:opacity-75 transition-opacity" />
        </div>
      )}
    </div>
  );
}

function DraggableCalendarEventBlock(props: EventBlockProps) {
  const { item } = props;
  const startMin = parseLocalTimeMinutes(item.startAt);
  const endMin = Math.max(startMin + 15, parseLocalTimeMinutes(item.endAt));
  const durationMin = endMin - startMin;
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
  if (props.item.readonly) {
    return <CalendarEventCardInner {...props} />;
  }
  return <DraggableCalendarEventBlock {...props} />;
}

interface TimeGridProps {
  days: string[];
  todayVn: string;
  items: UnifiedCalendarItem[];
  trackerState: TrackerState;
  showTemplateSchedule: boolean;
  timeFormat: '24h' | '12h';
  onClickSlot: (dateVn: string, startMin: number) => void;
  onEditEvent: (item: UnifiedCalendarItem) => void;
  onDeleteEvent: (id: string) => void;
  onToggleTask: (taskId: string, done: boolean) => void;
  onUnscheduleTask: (taskId: string) => void;
  onResizeEnd: (item: UnifiedCalendarItem, nextEndMin: number) => void;
}

export function TimeGrid({
  days,
  todayVn,
  items,
  trackerState,
  showTemplateSchedule,
  timeFormat,
  onClickSlot,
  onEditEvent,
  onDeleteEvent,
  onToggleTask,
  onUnscheduleTask,
  onResizeEnd
}: TimeGridProps) {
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
    const map: Record<string, ReturnType<typeof layoutOverlappingBlocks>> = {};
    for (const d of days) {
      const dayItems = items
        .filter((it) => !it.allDay && it.startAt.slice(0, 10) === d)
        .map((it) => {
          const sMin = parseLocalTimeMinutes(it.startAt);
          const crossesNextDay = it.endAt.slice(0, 10) > d;
          const eMin = crossesNextDay ? DAY_END_MIN : parseLocalTimeMinutes(it.endAt);
          return {
            id: it.id,
            item: it,
            startMin: sMin,
            endMin: Math.max(sMin + 15, eMin)
          };
        });
      map[d] = layoutOverlappingBlocks(dayItems, DAY_START_MIN, DAY_END_MIN);
    }
    return map;
  }, [days, items]);

  const nowTopPct =
    nowMinutes >= DAY_START_MIN && nowMinutes <= DAY_END_MIN
      ? ((nowMinutes - DAY_START_MIN) / (DAY_END_MIN - DAY_START_MIN)) * 100
      : null;

  // 30-min visual drop slots (also accepts 15-min resize; 30-min cells keep DOM lightweight)
  const slotStarts = useMemo(() => {
    const arr: number[] = [];
    for (let m = DAY_START_MIN; m < DAY_END_MIN; m += 30) {
      arr.push(m);
    }
    return arr;
  }, []);

  const hours = useMemo(
    () => Array.from({ length: TOTAL_HOURS }, (_, i) => GRID_START_HOUR + i),
    []
  );

  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface overflow-hidden">
      {/* Day column headers */}
      <div
        className="grid border-b border-border bg-surface-2/60"
        style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}
      >
        <div className="h-12 border-r border-border flex items-center justify-center text-[10px] font-mono text-ink-muted">
          GMT+7
        </div>
        {days.map((d) => {
          const dow = dayOfWeekVn(d);
          const isToday = d === todayVn;
          return (
            <div
              key={d}
              className={cn(
                'h-12 px-2 flex flex-col items-center justify-center border-r last:border-r-0 border-border',
                isToday && 'bg-accent-soft/45'
              )}
            >
              <span className="text-[11px] font-medium text-ink-muted">{WD_SHORT[dow]}</span>
              <span
                className={cn(
                  'font-mono text-sm tabular-nums leading-tight',
                  isToday ? 'font-bold text-accent' : 'font-semibold text-ink'
                )}
              >
                {Number(d.slice(8, 10))}/{Number(d.slice(5, 7))}
              </span>
            </div>
          );
        })}
      </div>

      {/* All-day row */}
      {hasAnyAllDay && (
        <div
          className="grid border-b border-border bg-surface"
          style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}
        >
          <div className="px-1 py-1.5 border-r border-border text-[10px] font-mono text-ink-muted text-center">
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
                      'w-full text-left truncate rounded px-1.5 py-0.5 text-[11px] font-medium border cursor-pointer',
                      meta.bg,
                      meta.fg,
                      meta.border
                    )}
                  >
                    {ev.title}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Scrollable time grid */}
      <div className="overflow-y-auto max-h-[640px]">
        <div
          className="grid relative"
          style={{
            gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))`,
            height: `${TOTAL_HEIGHT_PX}px`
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
                <span className="text-[11px] font-mono tabular-nums text-ink-muted -translate-y-2 inline-block">
                  {formatClock(`${String(h).padStart(2, '0')}:00`, timeFormat)}
                </span>
              </div>
            ))}
          </div>

          {/* Day columns */}
          {days.map((d) => {
            const templates = showTemplateSchedule ? templatePlanOfDay(trackerState, d) : [];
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
                  const topPx = ((m - DAY_START_MIN) / 60) * HOUR_HEIGHT_PX;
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
                  if (eMin <= DAY_START_MIN || sMin >= DAY_END_MIN) return null;
                  const topPct =
                    ((Math.max(sMin, DAY_START_MIN) - DAY_START_MIN) /
                      (DAY_END_MIN - DAY_START_MIN)) *
                    100;
                  const heightPct =
                    ((Math.min(eMin, DAY_END_MIN) - Math.max(sMin, DAY_START_MIN)) /
                      (DAY_END_MIN - DAY_START_MIN)) *
                    100;
                  const isShort = eMin - sMin <= 20;
                  return (
                    <div
                      key={`${d}-tpl-${i}`}
                      aria-hidden="true"
                      style={{ top: `${topPct}%`, height: `${heightPct}%` }}
                      className={cn(
                        'pointer-events-none absolute inset-x-1 rounded-md border border-dashed border-border-strong/55 bg-surface-2/45 px-1.5 overflow-hidden',
                        isShort ? 'py-0 flex items-center' : 'py-0.5'
                      )}
                    >
                      <span
                        className={cn(
                          'font-medium text-ink-muted truncate block',
                          isShort ? 'text-[9px] leading-none' : 'text-[10px]'
                        )}
                      >
                        {blk.l}
                        {blk.hard ? ' · cứng' : ''}
                      </span>
                    </div>
                  );
                })}

                {/* Real events & scheduled tasks */}
                {dayPositioned.map((pos) => {
                  const entry = pos.item as unknown as { item: UnifiedCalendarItem };
                  return (
                    <CalendarEventBlock
                      key={`${entry.item.source}-${entry.item.id}`}
                      item={entry.item}
                      topPct={pos.topPct}
                      heightPct={pos.heightPct}
                      column={pos.column}
                      columnCount={pos.columnCount}
                      timeFormat={timeFormat}
                      onEditEvent={onEditEvent}
                      onDeleteEvent={onDeleteEvent}
                      onToggleTask={onToggleTask}
                      onUnscheduleTask={onUnscheduleTask}
                      onResizeEnd={onResizeEnd}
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
  );
}
