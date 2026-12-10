import { useEffect, useMemo, useState } from 'react';
import { startTransition } from 'react';
import { useNavigate } from 'react-router';
import { CalendarDays, Lock, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { getVnDateParts } from '../../../shared/date-vn';
import { templatePlanOfDay, type TrackerState } from '../../../shared/roadmap/logic';
import type { UnifiedCalendarItem } from '../../../shared/types';
import { EVENT_COLOR_META } from './event-styles';

interface TodayTimelineCardProps {
  dateVn: string;
  items: UnifiedCalendarItem[];
  loading: boolean;
  trackerState: TrackerState;
  showTemplateSchedule: boolean;
  onAddEvent: () => void;
}

export function TodayTimelineCard({
  dateVn,
  items,
  loading,
  trackerState,
  showTemplateSchedule,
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
    () => (showTemplateSchedule ? templatePlanOfDay(trackerState, dateVn) : []),
    [showTemplateSchedule, trackerState, dateVn]
  );

  const activeTemplateIdx = useMemo(() => {
    if (!isToday) return -1;
    return templateBlocks.findIndex((b) => b.t <= nowHHmm && (!b.e || nowHHmm < b.e));
  }, [isToday, templateBlocks, nowHHmm]);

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
            {items.length > 0 && (
              <div className="space-y-2">
                {items.map((ev) => {
                  const meta = EVENT_COLOR_META[ev.color] ?? EVENT_COLOR_META.cobalt;
                  const timeLabel = ev.allDay
                    ? 'Cả ngày'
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
                              : ev.notes || 'Sự kiện lịch'}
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
                <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-ink-muted pt-1">
                  <span>Khung ngày mẫu</span>
                  {isToday && (
                    <span className="text-accent font-semibold">Vạch giờ {nowHHmm}</span>
                  )}
                </div>
                <ul className="divide-y divide-border/70 rounded-lg border border-border bg-bg/60 overflow-hidden">
                  {templateBlocks.map((b, idx) => {
                    const isActive = idx === activeTemplateIdx;
                    const isPast = isToday && Boolean(b.e) && b.e <= nowHHmm;
                    return (
                      <li
                        key={`${b.t}-${idx}`}
                        className={cn(
                          'px-3 py-2 flex items-start gap-3 text-xs transition-colors',
                          isActive && 'bg-accent-soft/75 border-l-[3px] border-l-accent',
                          isPast && 'bg-surface-2/40'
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
