import { useMemo, useState } from 'react';
import { AlertCircle, ChevronDown, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { usePutTrackerDoc, useTrackerDocs } from '@/features/tracker/queries';
import { addDaysVn } from '../../../shared/date-vn';
import {
  ROADMAP_PHASES,
  ROADMAP_STAGE_GOALS,
  ROADMAP_WEEK_TASKS
} from '../../../shared/roadmap/plan';
import {
  formatVnFullDate,
  formatVnShortDate,
  getRoadmapBackbone,
  getRoadmapStartVn,
  idxOfPlanDay,
  isAfterPlan,
  roadmapEndVn,
  roadWeekFor,
  startOffsetOf,
  weekOfPlanDay
} from '../../../shared/roadmap/logic';
import { FundsSection } from './FundsSection';
import { RoadmapHeatmap } from './RoadmapHeatmap';

function tagToneClass(tag: string): string {
  switch (tag) {
    case 'IT':
      return 'bg-ev-cobalt-bg text-ev-cobalt-fg border-ev-cobalt-border';
    case 'Content':
      return 'bg-ev-amber-bg text-ev-amber-fg border-ev-amber-border';
    case 'Tiếng':
      return 'bg-ev-plum-bg text-ev-plum-fg border-ev-plum-border';
    case 'Nền':
    case 'Phong cách':
      return 'bg-ev-sage-bg text-ev-sage-fg border-ev-sage-border';
    case 'SG':
    case 'Review':
      return 'bg-ev-terracotta-bg text-ev-terracotta-fg border-ev-terracotta-border';
    default:
      return 'bg-ev-slate-bg text-ev-slate-fg border-ev-slate-border';
  }
}

export function GoalsPage() {
  const todayVn = useTodayVn();
  const tracker = useTrackerDocs();
  const putTrackerDoc = usePutTrackerDoc();

  const state = tracker.state;
  const roadmapStartVn = getRoadmapStartVn(state);
  const roadmapEndDate = roadmapEndVn(roadmapStartVn);
  const roadmapOffset = startOffsetOf(roadmapStartVn);
  const backboneGoal = getRoadmapBackbone(state);

  const planCompleted = isAfterPlan(todayVn, roadmapStartVn);
  // Giai đoạn 2 (06/02–30/06/2027) và Giai đoạn 3 (01/07–31/12/2027) vẫn diễn ra sau khi kết thúc lộ trình 90 ngày
  const currentStageId =
    todayVn < '2027-02-06'
      ? 1
      : todayVn < '2027-07-01'
        ? 2
        : todayVn <= '2027-12-31'
          ? 3
          : -1;
  const currentRoadWeek =
    idxOfPlanDay(todayVn, roadmapStartVn) >= 0
      ? roadWeekFor(weekOfPlanDay(todayVn, roadmapStartVn))
      : 1;

  const [openStages, setOpenStages] = useState<Set<number>>(() => new Set([currentStageId]));
  const [openWeeks, setOpenWeeks] = useState<Set<number>>(() => new Set([currentRoadWeek]));

  const roadmapTotals = useMemo(() => {
    let total = 0;
    let done = 0;
    ROADMAP_WEEK_TASKS.forEach((tasks, idx) => {
      const wn = idx + 1;
      tasks.forEach((_t, i) => {
        total++;
        if (state.road.done[`w${wn}-${i}`]) done++;
      });
    });
    return { total, done };
  }, [state.road.done]);

  const toggleStage = (id: number) => {
    setOpenStages((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleWeek = (wn: number) => {
    setOpenWeeks((prev) => {
      const next = new Set(prev);
      if (next.has(wn)) next.delete(wn);
      else next.add(wn);
      return next;
    });
  };

  const handleToggleRoadTask = (taskId: string, checked: boolean) => {
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — đã chặn tick để bảo vệ tiến độ cũ.');
      return;
    }
    const nextDone: Record<string, boolean> = { ...state.road.done };
    if (checked) {
      nextDone[taskId] = true;
    } else {
      delete nextDone[taskId];
    }
    putTrackerDoc.mutate({ id: 'road', data: { done: nextDone } });
  };

  // Precompute phases with absolute week numbers (1..12) so task IDs `w{n}-{i}` match 1:1 with classic
  const phasesWithWeeks = useMemo(() => {
    let wnCursor = 0;
    return ROADMAP_PHASES.map((phase) => {
      let phaseTotal = 0;
      let phaseDone = 0;

      const weeks = phase.weeks.map((tasks) => {
        wnCursor++;
        const wn = wnCursor;
        const mon = addDaysVn(roadmapStartVn, (wn - 1) * 7 - roadmapOffset);
        const startDate = wn === 1 ? roadmapStartVn : mon;
        const endDate = wn === 12 ? roadmapEndDate : addDaysVn(mon, 6);
        const doneCount = tasks.filter((_t, i) => Boolean(state.road.done[`w${wn}-${i}`])).length;

        phaseTotal += tasks.length;
        phaseDone += doneCount;

        return {
          wn,
          label: wn === 12 ? 'Tuần 12+' : `Tuần ${wn}`,
          range: `${formatVnShortDate(startDate)}–${formatVnShortDate(endDate)}`,
          tasks,
          doneCount
        };
      });

      return {
        name: phase.name,
        phaseTotal,
        phaseDone,
        weeks
      };
    });
  }, [state.road.done, roadmapStartVn, roadmapOffset, roadmapEndDate]);

  return (
    <div className="space-y-8">
      {/* Page Masthead */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5 min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
            <span className="tabular-nums">
              {formatVnFullDate(roadmapStartVn)} → {formatVnFullDate(roadmapEndDate)}
            </span>
            <span aria-hidden="true">·</span>
            <span>90 ngày</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Mục tiêu
          </h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            <strong className="font-semibold text-ink">Xương sống:</strong> {backboneGoal}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums shrink-0">
          {planCompleted && (
            <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/30 text-xs">
              Lộ trình 90 ngày đã hoàn tất
            </Badge>
          )}
          <span className="rounded-full border border-border bg-surface px-3 py-1.5 text-ink">
            Lộ trình: <strong>{roadmapTotals.done}/{roadmapTotals.total}</strong> việc
          </span>
        </div>
      </section>

      {planCompleted && (
        <Card className="border-status-success/40 bg-status-success-soft/35">
          <CardContent className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-status-success-fg">
                Chúc mừng! Chặng đường 90 ngày ({formatVnFullDate(roadmapStartVn)} – {formatVnFullDate(roadmapEndDate)}) đã hoàn tất.
              </p>
              <p className="text-xs text-ink-secondary">
                Toàn bộ biểu đồ nhiệt, quỹ tiết kiệm và danh sách việc cũ vẫn được lưu nguyên vẹn. Bạn có thể đổi ngày bắt đầu trong Cài đặt khi muốn chạy chu kỳ 90 ngày tiếp theo.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {tracker.isLoading ? (
        <div className="space-y-6">
          <Card>
            <CardContent className="py-6 space-y-4">
              <Skeleton className="h-6 w-52" />
              <Skeleton className="h-44 w-full max-w-2xl rounded-lg" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-6 space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </CardContent>
          </Card>
        </div>
      ) : tracker.isError ? (
        <Card className="border-status-danger/40">
          <CardContent className="py-6 flex flex-col items-center text-center gap-3">
            <div className="size-10 rounded-xl bg-status-danger-soft text-status-danger-fg flex items-center justify-center">
              <AlertCircle className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">Không tải được dữ liệu Mục tiêu</p>
              <p className="text-xs text-ink-muted">
                Kết nối tạm gián đoạn. Hãy thử tải lại dữ liệu Lộ trình.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void tracker.refetch()}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* SECTION 1: 13x7 Heatmap (90 days) */}
          <section aria-labelledby="goals-heatmap-heading">
            <RoadmapHeatmap state={state} todayVn={todayVn} />
          </section>

          {/* SECTION 2: 3 Quỹ tiết kiệm */}
          <section aria-labelledby="goals-funds-heading">
            <FundsSection state={state} isReady={tracker.isReady} />
          </section>

          {/* SECTION 3: Mục tiêu theo giai đoạn */}
          <section aria-labelledby="stage-goals-heading" className="space-y-3">
            <div className="space-y-0.5">
              <h2
                id="stage-goals-heading"
                className="font-display text-2xl font-semibold text-ink"
              >
                Mục tiêu theo giai đoạn
              </h2>
              <p className="text-sm text-ink-secondary">
                Đo bằng việc mình làm được (số buổi stream, số CV), không đo bằng lượt xem.
              </p>
            </div>

            <div className="space-y-2.5">
              {ROADMAP_STAGE_GOALS.map((stage) => {
                const isCurrent = stage.id === currentStageId;
                const isOpen = openStages.has(stage.id);
                const panelId = `stage-panel-${stage.id}`;

                return (
                  <Card
                    key={stage.id}
                    size="sm"
                    className={cn(
                      'min-w-0 py-0',
                      isCurrent && 'border-accent/50'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleStage(stage.id)}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-surface-2/60 transition-colors duration-120 cursor-pointer min-h-12"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-semibold text-sm sm:text-base text-ink">
                          {stage.title}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-ink-muted">
                          {stage.range}
                        </span>
                        {isCurrent && (
                          <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                            Đang ở giai đoạn này
                          </Badge>
                        )}
                      </div>
                      <ChevronDown
                        className={cn(
                          'size-4 text-ink-muted transition-transform duration-180 shrink-0',
                          isOpen && 'rotate-180'
                        )}
                        aria-hidden="true"
                      />
                    </button>

                    {isOpen && (
                      <div id={panelId} className="border-t border-border px-4 py-3.5 bg-bg/50">
                        <dl className="space-y-2.5 text-sm">
                          {stage.items.map(([pillar, desc]) => (
                            <div
                              key={pillar}
                              className="grid grid-cols-1 gap-0.5 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-3"
                            >
                              <dt className="font-mono text-xs font-semibold uppercase tracking-wide text-ink-muted sm:pt-0.5">
                                {pillar}
                              </dt>
                              <dd className="text-ink-secondary leading-relaxed">{desc}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          </section>

          {/* SECTION 4: Việc từng tuần (Roadmap checklist across all 12 roadmap weeks) */}
          <section aria-labelledby="roadmap-weeks-heading" className="space-y-5">
            <div className="space-y-0.5">
              <h2
                id="roadmap-weeks-heading"
                className="font-display text-2xl font-semibold text-ink"
              >
                Việc từng tuần
              </h2>
              <p className="text-sm text-ink-secondary">
                Tuần đang ở được mở sẵn. Việc tick ở đây tự đồng bộ ngay với màn hình Hôm nay.
              </p>
            </div>

            <div className="space-y-6">
              {phasesWithWeeks.map((phase) => (
                <div key={phase.name} className="space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-ink">
                      {phase.name}
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-ink-muted">
                      {phase.phaseDone}/{phase.phaseTotal} việc
                    </span>
                  </div>

                  <div className="space-y-2">
                    {phase.weeks.map((wk) => {
                      const isCurrent = wk.wn === currentRoadWeek;
                      const isOpen = openWeeks.has(wk.wn);
                      const allDone = wk.doneCount === wk.tasks.length && wk.tasks.length > 0;
                      const panelId = `road-week-${wk.wn}`;

                      return (
                        <Card
                          key={wk.wn}
                          size="sm"
                          className={cn(
                            'min-w-0 py-0',
                            isCurrent && 'border-accent/55'
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => toggleWeek(wk.wn)}
                            aria-expanded={isOpen}
                            aria-controls={panelId}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2/60 transition-colors duration-120 cursor-pointer min-h-12"
                          >
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="font-semibold text-sm text-ink">{wk.label}</span>
                              <span className="font-mono text-xs tabular-nums text-ink-muted">
                                {wk.range}
                              </span>
                              <span
                                className={cn(
                                  'font-mono text-xs tabular-nums px-2 py-0.5 rounded-full',
                                  allDone
                                    ? 'bg-status-success-soft text-status-success-fg font-medium'
                                    : 'bg-surface-2 text-ink-secondary'
                                )}
                              >
                                {wk.doneCount}/{wk.tasks.length} việc
                              </span>
                              {isCurrent && (
                                <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                                  Bạn đang ở đây
                                </Badge>
                              )}
                            </div>

                            <ChevronDown
                              className={cn(
                                'size-4 text-ink-muted transition-transform duration-180 shrink-0',
                                isOpen && 'rotate-180'
                              )}
                              aria-hidden="true"
                            />
                          </button>

                          {isOpen && (
                            <div
                              id={panelId}
                              className="border-t border-border divide-y divide-border bg-bg/50"
                            >
                              {wk.tasks.map(([tag, text], taskIdx) => {
                                const taskId = `w${wk.wn}-${taskIdx}`;
                                const checked = Boolean(state.road.done[taskId]);

                                return (
                                  <label
                                    key={taskId}
                                    className="flex items-start gap-3 px-4 py-3 min-h-11 cursor-pointer hover:bg-surface-2/50 transition-colors duration-120"
                                  >
                                    <Checkbox
                                      aria-label={`${tag}: ${text}`}
                                      checked={checked}
                                      onCheckedChange={(val) =>
                                        handleToggleRoadTask(taskId, Boolean(val))
                                      }
                                      className="mt-0.5"
                                    />
                                    <span className="flex flex-wrap items-baseline gap-2 min-w-0 flex-1 text-sm leading-snug">
                                      <span
                                        className={cn(
                                          'inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-medium shrink-0',
                                          tagToneClass(tag)
                                        )}
                                      >
                                        {tag}
                                      </span>
                                      <span
                                        className={cn(
                                          'min-w-0 break-words',
                                          checked
                                            ? 'line-through text-ink-muted'
                                            : 'text-ink'
                                        )}
                                      >
                                        {text}
                                      </span>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
