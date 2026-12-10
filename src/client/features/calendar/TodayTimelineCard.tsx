import { useEffect, useMemo, useState } from 'react';
import { startTransition } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, CalendarDays, Lock, Plus, Repeat } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, getVnDateParts } from '../../../shared/date-vn';
import { templatePlanOfDay, type TrackerState } from '../../../shared/roadmap/logic';
import type { UnifiedCalendarItem } from '../../../shared/types';
import { EVENT_COLOR_META } from './event-styles';

interface TodayTimelineCardProps {
  dateVn: string;
  items: UnifiedCalendarItem[];
  loading: boolean;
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
  trackerState,
  showTemplateSchedule,
  deepWorkWindow,
  onAddEvent
}: TodayTimelineCardProps) {
  const navigate = useNavigate();
  const todayVn = useTodayVn();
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

  // Lọc chính xác sự kiện thuộc ngày này (tránh sự kiện kết thúc đúng 00:00 bị tràn sang ngày hôm sau)
  const visibleItems = useMemo(() => {
    const nextD = addDaysVn(dateVn, 1);
    return items.filter((ev) => {
      const startD = ev.startAt.slice(0, 10);
      const endD = ev.endAt.slice(0, 10);
      if (ev.allDay) return dateVn >= startD && dateVn <= endD;
      return ev.startAt < `${nextD}T00:00` && ev.endAt > `${dateVn}T00:00`;
    });
  }, [items, dateVn]);

  // Phát hiện xung đột giữa sự kiện thực tế (lịch + việc đã xếp giờ) với từng khung mẫu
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
    // Luôn hiện các khung cứng bị trùng lịch để người dùng không bỏ lỡ cảnh báo
    templateBlocks.forEach((b, idx) => {
      if (b.hard && (blockConflicts[idx]?.length ?? 0) > 0) picked.add(idx);
    });
    return Array.from(picked).sort((a, b) => a - b);
  }, [showAllTemplate, templateBlocks, isToday, activeTemplateIdx, nowHHmm, blockConflicts]);

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">
            <CalendarDays className="size-4 text-accent shrink-0" aria-hidden="true" />
            <span>Dòng thời gian hôm nay</span>
          </CardTitle>
          <CardDescription>
            {isToday ? (
              <span className="font-mono tabular-nums">Hiện tại {nowHHmm} · </span>
            ) : null}
            Sự kiện lịch, việc đã xếp giờ và khung mẫu
          </CardDescription>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={onAddEvent}
            aria-label="Thêm sự kiện mới"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Sự kiện</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => startTransition(() => navigate('/calendar'))}
          >
            Mở Lịch
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {loading ? (
          <div className="space-y-2.5">
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-4/5 rounded-lg" />
          </div>
        ) : (
          <>
            {/* Real Events & Scheduled Tasks */}
            {visibleItems.length > 0 && (
              <div className="space-y-2">
                {visibleItems.map((ev) => {
                  const meta = EVENT_COLOR_META[ev.color] ?? EVENT_COLOR_META.cobalt;
                  const startD = ev.startAt.slice(0, 10);
                  const endD = ev.endAt.slice(0, 10);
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
                  return (
                    <div
                      key={`${ev.source}-${ev.id}`}
                      className={cn(
                        'rounded-lg border border-l-[3px] px-3 py-2 flex items-center justify-between gap-3',
                        meta.bg,
                        meta.fg,
                        meta.border
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {ev.readonly && <Lock className="size-3 shrink-0 opacity-75" />}
                          {ev.isRecurring && <Repeat className="size-3 shrink-0 opacity-75" />}
                          <span
                            className={cn(
                              'text-sm font-medium truncate',
                              ev.taskStatus === 'done' && 'line-through'
                            )}
                          >
                            {ev.title}
                          </span>
                        </div>
                        <div className="text-[11px]">
                          {ev.source === 'google'
                            ? 'Google Calendar · Chỉ đọc'
                            : ev.source === 'task'
                              ? 'Việc đã xếp lịch'
                              : ev.notes || (ev.isRecurring ? 'Sự kiện lặp hằng tuần' : 'Sự kiện lịch')}
                        </div>
                      </div>
                      <span className="font-mono text-xs tabular-nums shrink-0">{timeLabel}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Template Day Schedule Layer */}
            {templateBlocks.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-wider text-ink-muted pt-1 flex-wrap">
                  <span>Khung ngày mẫu</span>
                  <div className="flex items-center gap-2">
                    {hardConflictCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-status-warning-fg font-semibold normal-case tracking-normal">
                        <AlertTriangle className="size-3" aria-hidden="true" />
                        {hardConflictCount} khung cứng trùng lịch
                      </span>
                    )}
                    {isToday && (
                      <span className="text-accent font-semibold">Vạch giờ {nowHHmm}</span>
                    )}
                    {templateBlocks.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setShowAllTemplate((prev) => !prev)}
                        className="normal-case tracking-normal font-sans text-xs font-medium text-accent hover:underline cursor-pointer"
                      >
                        {showAllTemplate ? 'Thu gọn' : `Xem cả ngày (${templateBlocks.length})`}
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
                              <Badge variant="outline" className="text-[10px] h-4 px-1.5">
                                cứng
                              </Badge>
                            )}
                            {hasConflict && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-4 px-1.5 text-status-warning-fg bg-status-warning-soft border-status-warning/40 gap-1"
                              >
                                <AlertTriangle className="size-2.5" aria-hidden="true" />
                                Trùng: {conflicts[0].title}
                                {conflicts.length > 1 ? ` +${conflicts.length - 1}` : ''}
                              </Badge>
                            )}
                          </div>
                          {b.s && <p className="text-[11px] text-ink-muted mt-0.5">{b.s}</p>}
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
