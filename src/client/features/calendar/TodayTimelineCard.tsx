import { startTransition, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, CalendarDays, Lock, Plus, Repeat } from 'lucide-react';
import { useUpdateTask } from '@/features/tasks/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-blocks';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn, getVnDateParts } from '../../../shared/date-vn';
import { templatePlanOfDay, type TrackerState } from '../../../shared/roadmap/logic';
import type { UnifiedCalendarItem } from '../../../shared/types';
import { EVENT_COLOR_META } from './event-styles';

interface TodayTimelineCardProps {
  dateVn: string;
  items: UnifiedCalendarItem[];
  loading: boolean;
  isError?: boolean;
  onRetry?: () => void;
  trackerState: TrackerState;
  showTemplateSchedule: boolean;
  deepWorkWindow?: string;
  onAddEvent: () => void;
}

function getEventTimeBoundsOnDay(ev: UnifiedCalendarItem, dateVn: string): [string, string] | null {
  if (ev.allDay) return null;
  const startD = ev.startAt.slice(0, 10);
  const endD = ev.endAt.slice(0, 10);
  const startHHmm = startD < dateVn ? '00:00' : ev.startAt.slice(11, 16);
  const endHHmm = endD > dateVn ? '24:00' : ev.endAt.slice(11, 16);
  if (endHHmm <= startHHmm) return null;
  return [startHHmm, endHHmm];
}

export function TodayTimelineCard({
  dateVn,
  items,
  loading,
  isError = false,
  onRetry,
  trackerState,
  showTemplateSchedule,
  deepWorkWindow,
  onAddEvent
}: TodayTimelineCardProps) {
  const navigate = useNavigate();
  const todayVn = useTodayVn();
  const updateTask = useUpdateTask();
  const [nowHHmm, setNowHHmm] = useState(() => {
    const vn = getVnDateParts();
    return `${String(vn.hour).padStart(2, '0')}:${String(vn.minute).padStart(2, '0')}`;
  });
  const isToday = dateVn === todayVn;

  useEffect(() => {
    const id = window.setInterval(() => {
      const vn = getVnDateParts();
      setNowHHmm(`${String(vn.hour).padStart(2, '0')}:${String(vn.minute).padStart(2, '0')}`);
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const templateBlocks = useMemo(
    () => (showTemplateSchedule ? templatePlanOfDay(trackerState, dateVn, deepWorkWindow) : []),
    [showTemplateSchedule, trackerState, dateVn, deepWorkWindow]
  );

  const visibleItems = useMemo(() => {
    const nextD = addDaysVn(dateVn, 1);
    return items.filter((ev) => {
      const startD = ev.startAt.slice(0, 10);
      const endD = ev.endAt.slice(0, 10);
      if (ev.allDay) return dateVn >= startD && dateVn <= endD;
      return ev.startAt < `${nextD}T00:00` && ev.endAt > `${dateVn}T00:00`;
    });
  }, [items, dateVn]);

  const blockConflicts = useMemo(() => {
    const timedEvents = visibleItems
      .map((ev) => {
        const bounds = getEventTimeBoundsOnDay(ev, dateVn);
        return bounds ? { ev, start: bounds[0], end: bounds[1] } : null;
      })
      .filter((x): x is { ev: UnifiedCalendarItem; start: string; end: string } => x !== null);

    return templateBlocks.map((b) => {
      if (!b.e) return [];
      return timedEvents
        .filter(({ start, end }) => start < b.e! && end > b.t)
        .map(({ ev }) => ev);
    });
  }, [visibleItems, dateVn, templateBlocks]);

  const hardConflictCount = useMemo(
    () =>
      templateBlocks.reduce(
        (acc, b, idx) => acc + (b.hard && (blockConflicts[idx]?.length ?? 0) > 0 ? 1 : 0),
        0
      ),
    [templateBlocks, blockConflicts]
  );

  const [showAllTemplate, setShowAllTemplate] = useState(false);

  const activeTemplateIdx = useMemo(() => {
    if (!isToday) return -1;
    return templateBlocks.findIndex((b) => b.t <= nowHHmm && (!b.e || nowHHmm < b.e));
  }, [isToday, templateBlocks, nowHHmm]);

  const visibleTemplateIndices = useMemo(() => {
    if (showAllTemplate || templateBlocks.length <= 2) {
      return templateBlocks.map((_, idx) => idx);
    }
    const picked = new Set<number>();
    if (isToday) {
      if (activeTemplateIdx >= 0) {
        picked.add(activeTemplateIdx);
        if (activeTemplateIdx + 1 < templateBlocks.length) {
          picked.add(activeTemplateIdx + 1);
        } else if (activeTemplateIdx - 1 >= 0) {
          picked.add(activeTemplateIdx - 1);
        }
      } else {
        const nextIdx = templateBlocks.findIndex((b) => b.t > nowHHmm);
        const startIdx = nextIdx >= 0 ? nextIdx : Math.max(0, templateBlocks.length - 2);
        picked.add(startIdx);
        if (startIdx + 1 < templateBlocks.length) picked.add(startIdx + 1);
      }
    } else {
      picked.add(0);
      if (templateBlocks.length > 1) picked.add(1);
    }
    templateBlocks.forEach((b, idx) => {
      if (b.hard && (blockConflicts[idx]?.length ?? 0) > 0) picked.add(idx);
    });
    return Array.from(picked).sort((a, b) => a - b);
  }, [showAllTemplate, templateBlocks, isToday, activeTemplateIdx, nowHHmm, blockConflicts]);

  return (
    <Card className="min-w-0 py-0 gap-0 overflow-hidden">
      <CardHeader className="flex flex-nowrap flex-row items-center justify-between gap-2 px-4 py-3 border-b border-border">
        <CardTitle className="flex items-center gap-2 min-w-0 text-sm font-semibold">
          <CalendarDays className="size-4 text-accent shrink-0" aria-hidden="true" />
          <span className="truncate">
            {isToday ? 'Dòng thời gian hôm nay' : `Dòng thời gian ${formatDdMmVn(dateVn)}`}
          </span>
          {isToday && (
            <span className="font-mono text-xs font-normal tabular-nums text-ink-muted shrink-0">
              {nowHHmm}
            </span>
          )}
        </CardTitle>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            variant="ghost"
            size="xs"
            onClick={onAddEvent}
            aria-label="Thêm sự kiện mới"
            className="min-h-9 sm:min-h-7 px-2"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Sự kiện</span>
          </Button>
          <Button
            variant="outline"
            size="xs"
            onClick={() => startTransition(() => navigate('/calendar'))}
            className="min-h-9 sm:min-h-7 px-2.5"
          >
            Lịch
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-3.5 space-y-3">
        {loading ? (
          <div className="space-y-2.5">
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-4/5 rounded-lg" />
          </div>
        ) : isError ? (
          <ErrorState
            compact
            title="Không tải được lịch trong ngày"
            onRetry={onRetry}
          />
        ) : (
          <>
            {visibleItems.length > 0 && (
              <div className="space-y-2">
                {visibleItems.map((ev) => {
                  const meta = EVENT_COLOR_META[ev.color] ?? EVENT_COLOR_META.cobalt;
                  const startD = ev.startAt.slice(0, 10);
                  const endD = ev.endAt.slice(0, 10);
                  const bounds = getEventTimeBoundsOnDay(ev, dateVn);
                  const isLiveNow = Boolean(
                    isToday && bounds && bounds[0] <= nowHHmm && nowHHmm < bounds[1]
                  );
                  const timeLabel = ev.allDay
                    ? startD !== endD
                      ? `Cả ngày (${startD.slice(8, 10)}/${startD.slice(5, 7)}–${endD.slice(8, 10)}/${endD.slice(5, 7)})`
                      : 'Cả ngày'
                    : startD < dateVn && endD > dateVn
                      ? 'Nhiều ngày'
                      : startD < dateVn
                        ? `00:00–${ev.endAt.slice(11, 16)}`
                        : endD > dateVn
                          ? `${ev.startAt.slice(11, 16)}–24:00`
                          : `${ev.startAt.slice(11, 16)}–${ev.endAt.slice(11, 16)}`;

                  const isTask = ev.source === 'task';
                  const isDone = ev.taskStatus === 'done';

                  return (
                    <div
                      key={`${ev.source}-${ev.id}`}
                      className={cn(
                        'rounded-lg border border-l-[3px] px-3 py-2 flex items-center justify-between gap-2.5 transition-colors',
                        meta.bg,
                        meta.fg,
                        meta.border,
                        isLiveNow && 'ring-1 ring-accent/55'
                      )}
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        {isTask && (
                          <Checkbox
                            className="mt-0.5 bg-surface/80"
                            aria-label={`Hoàn thành việc ${ev.title}`}
                            checked={isDone}
                            onCheckedChange={(v) =>
                              updateTask.mutate({
                                id: ev.taskId ?? ev.id,
                                payload: { status: v ? 'done' : 'todo' }
                              })
                            }
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {ev.readonly && <Lock className="size-3 shrink-0 opacity-75" />}
                            {ev.isRecurring && <Repeat className="size-3 shrink-0 opacity-75" />}
                            <span
                              className={cn(
                                'text-sm font-medium truncate',
                                isDone && 'line-through opacity-75'
                              )}
                            >
                              {ev.title}
                            </span>
                            {isLiveNow && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-surface/85 px-1.5 py-0.5 text-xs font-semibold text-accent shrink-0">
                                <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                                Đang diễn ra
                              </span>
                            )}
                          </div>
                          {(ev.source === 'google' || ev.notes) && (
                            <div className="text-xs opacity-85 truncate">
                              {ev.source === 'google' ? 'Google · Chỉ đọc' : ev.notes}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-xs tabular-nums shrink-0">{timeLabel}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {visibleItems.length === 0 && templateBlocks.length === 0 && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-bg/50 px-3 py-2.5">
                <p className="text-xs text-ink-muted">Hôm nay đang thoáng lịch.</p>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => startTransition(() => navigate('/calendar'))}
                  className="bg-surface text-ink min-h-8 sm:min-h-7 shrink-0"
                >
                  + Thêm lịch
                </Button>
              </div>
            )}

            {templateBlocks.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs font-mono uppercase tracking-wider text-ink-muted pt-1 flex-wrap">
                  <span>Khung mẫu</span>
                  <div className="flex items-center gap-2">
                    {hardConflictCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-status-warning-fg font-semibold normal-case tracking-normal">
                        <AlertTriangle className="size-3" aria-hidden="true" />
                        {hardConflictCount} trùng lịch
                      </span>
                    )}
                    {templateBlocks.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setShowAllTemplate((prev) => !prev)}
                        className="normal-case tracking-normal font-sans text-xs font-medium text-accent hover:underline cursor-pointer inline-flex items-center min-h-11 sm:min-h-0 px-1 -my-2 sm:my-0"
                      >
                        {showAllTemplate ? 'Thu gọn' : `Cả ngày (${templateBlocks.length})`}
                      </button>
                    )}
                  </div>
                </div>
                <ul className="divide-y divide-border/70 rounded-lg border border-border bg-bg/60 overflow-hidden">
                  {visibleTemplateIndices.map((idx) => {
                    const b = templateBlocks[idx];
                    const isActive = idx === activeTemplateIdx;
                    const isPast = isToday && Boolean(b.e) && b.e <= nowHHmm;
                    const conflicts = blockConflicts[idx] ?? [];
                    const hasConflict = conflicts.length > 0;
                    return (
                      <li
                        key={`${b.t}-${idx}`}
                        className={cn(
                          'px-3 py-2 flex items-start gap-3 text-xs transition-colors',
                          isActive && 'bg-accent-soft/75 border-l-[3px] border-l-accent',
                          !isActive &&
                            hasConflict &&
                            b.hard &&
                            'bg-status-warning-soft/35 border-l-[3px] border-l-status-warning',
                          isPast && !hasConflict && 'bg-surface-2/40'
                        )}
                      >
                        <span
                          className={cn(
                            'font-mono tabular-nums shrink-0 w-22',
                            isPast ? 'text-ink-muted' : 'text-ink-secondary'
                          )}
                        >
                          {b.t}
                          {b.e ? `–${b.e}` : ''}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={cn(
                                'font-medium',
                                isActive
                                  ? 'text-accent-soft-fg font-semibold'
                                  : isPast
                                    ? 'text-ink-muted line-through decoration-border-strong'
                                    : 'text-ink'
                              )}
                            >
                              {b.l}
                            </span>
                            {b.hard && (
                              <Badge
                                variant="outline"
                                className="text-xs h-4 px-1.5"
                                title="Khung giờ cố định, không nên dời"
                              >
                                cố định
                              </Badge>
                            )}
                            {hasConflict && (
                              <Badge
                                variant="outline"
                                className="text-xs h-4 px-1.5 text-status-warning-fg bg-status-warning-soft border-status-warning/40 gap-1"
                              >
                                <AlertTriangle className="size-2.5" aria-hidden="true" />
                                Trùng: {conflicts[0].title}
                                {conflicts.length > 1 ? ` +${conflicts.length - 1}` : ''}
                              </Badge>
                            )}
                          </div>
                          {b.s && <p className="text-xs text-ink-muted mt-0.5">{b.s}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
