import { startTransition, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, ChevronDown, ChevronsDownUp, ChevronsUpDown, Filter, Plus, Settings, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { usePreferences, useUpdatePreferences } from '@/features/preferences/queries';
import { useCreateTask } from '@/features/tasks/queries';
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
import { WeeklyPulseSheet } from '@/features/today/WeeklyPulseSheet';
import { FundsSection } from './FundsSection';
import { RoadmapDailyWeeklyPanel } from './RoadmapDailyWeeklyPanel';
import { RoadmapHeatmap } from './RoadmapHeatmap';

type WeekTaskFilter = 'all' | 'IT' | 'Content' | 'Tiếng' | 'todo';

const WEEK_FILTERS: Array<{ id: WeekTaskFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'IT', label: 'IT' },
  { id: 'Content', label: 'Nội dung' },
  { id: 'Tiếng', label: 'Tiếng' },
  { id: 'todo', label: 'Chưa xong' }
];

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
  const navigate = useNavigate();
  const todayVn = useTodayVn();
  const { preferences } = usePreferences();
  const updatePrefs = useUpdatePreferences();
  const tracker = useTrackerDocs();
  const putTrackerDoc = usePutTrackerDoc();
  const createTask = useCreateTask();
  const [goalsTab, setGoalsTab] = useState<'plan' | 'journal'>('plan');
  const [weeklyPulseOpen, setWeeklyPulseOpen] = useState(false);

  const state = tracker.state;
  const roadmapStartVn = getRoadmapStartVn(state);
  const roadmapEndDate = roadmapEndVn(roadmapStartVn);
  const roadmapOffset = startOffsetOf(roadmapStartVn);
  const backboneGoal = getRoadmapBackbone(state);

  const planCompleted = isAfterPlan(todayVn, roadmapStartVn);
  const stage2Start = addDaysVn(roadmapStartVn, 28);
  const stage3Start = addDaysVn(roadmapStartVn, 56);
  const currentStageId = planCompleted
    ? -1
    : todayVn < stage2Start
      ? 1
      : todayVn < stage3Start
        ? 2
        : 3;
  const currentRoadWeek =
    idxOfPlanDay(todayVn, roadmapStartVn) >= 0
      ? roadWeekFor(weekOfPlanDay(todayVn, roadmapStartVn))
      : 1;

  const [openStages, setOpenStages] = useState<Set<number>>(() => new Set([currentStageId]));
  const [openWeeks, setOpenWeeks] = useState<Set<number>>(() => new Set([currentRoadWeek]));
  const [weekFilter, setWeekFilter] = useState<WeekTaskFilter>('all');
  const [addedToTasksIds, setAddedToTasksIds] = useState<Set<string>>(() => new Set());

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
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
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

  const handlePushToTasks = (taskId: string, weekLabel: string, tag: string, text: string) => {
    createTask.mutate(
      {
        title: text.slice(0, 200),
        notes: `Từ Lộ trình 90 ngày · ${weekLabel} (${tag})`,
        dueDateVn: todayVn,
        priority: 1
      },
      {
        onSuccess: () => {
          setAddedToTasksIds((prev) => new Set(prev).add(taskId));
          toast.success(`Đã thêm "${text}" vào Việc hôm nay`);
        }
      }
    );
  };

  // Precompute phases with absolute week numbers (1..12) preserving original taskIdx for `w{n}-{i}` IDs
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
        const indexedTasks = tasks.map(([tag, text], taskIdx) => ({
          taskId: `w${wn}-${taskIdx}`,
          tag,
          text,
          checked: Boolean(state.road.done[`w${wn}-${taskIdx}`])
        }));
        const doneCount = indexedTasks.filter((t) => t.checked).length;

        phaseTotal += indexedTasks.length;
        phaseDone += doneCount;

        const visibleTasks = indexedTasks.filter((item) => {
          if (weekFilter === 'all') return true;
          if (weekFilter === 'todo') return !item.checked;
          return item.tag === weekFilter;
        });

        return {
          wn,
          label: wn === 12 ? 'Tuần 12+' : `Tuần ${wn}`,
          range: `${formatVnShortDate(startDate)}–${formatVnShortDate(endDate)}`,
          allTasks: indexedTasks,
          visibleTasks,
          doneCount
        };
      });

      return {
        name: phase.name,
        phaseTotal,
        phaseDone,
        weeks: weekFilter === 'all' ? weeks : weeks.filter((wk) => wk.visibleTasks.length > 0)
      };
    }).filter((phase) => weekFilter === 'all' || phase.weeks.length > 0);
  }, [state.road.done, roadmapStartVn, roadmapOffset, roadmapEndDate, weekFilter]);

  const allVisibleWeekNumbers = useMemo(
    () => phasesWithWeeks.flatMap((p) => p.weeks.map((w) => w.wn)),
    [phasesWithWeeks]
  );

  const allExpanded =
    allVisibleWeekNumbers.length > 0 &&
    allVisibleWeekNumbers.every((wn) => openWeeks.has(wn));

  const handleToggleExpandAll = () => {
    if (allExpanded) {
      setOpenWeeks(new Set());
    } else {
      setOpenWeeks(new Set(allVisibleWeekNumbers));
    }
  };

  const handleSelectWeekFilter = (next: WeekTaskFilter) => {
    setWeekFilter(next);
    if (next !== 'all') {
      // Auto-expand all weeks when applying a tag/todo filter so matches are immediately visible
      setOpenWeeks(new Set(Array.from({ length: ROADMAP_WEEK_TASKS.length }, (_, i) => i + 1)));
    }
  };

  return (
    <Tabs
      value={goalsTab}
      onValueChange={(v) => setGoalsTab(v as 'plan' | 'journal')}
      className="space-y-4"
    >
      <PageHeader
        title="Mục tiêu"
        description={`Chu kỳ 90 ngày: ${formatVnFullDate(roadmapStartVn)} → ${formatVnFullDate(roadmapEndDate)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
            <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-2/60 px-2.5 py-1.5">
              <Switch
                id="goals-roadmap-today-toggle"
                checked={preferences.roadmapModeEnabled}
                onCheckedChange={(checked) => {
                  updatePrefs.mutate(
                    { roadmapModeEnabled: Boolean(checked) },
                    {
                      onSuccess: () => {
                        toast.success(
                          checked
                            ? 'Đã bật thẻ Nhật ký Lộ trình ở cuối trang Hôm nay'
                            : 'Đã ẩn thẻ Lộ trình khỏi trang Hôm nay'
                        );
                      }
                    }
                  );
                }}
              />
              <Label
                htmlFor="goals-roadmap-today-toggle"
                className="text-xs font-medium text-ink-secondary cursor-pointer whitespace-nowrap"
              >
                Hiện trên Hôm nay
              </Label>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
              {planCompleted && (
                <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/30 text-xs">
                  Hoàn tất 90 ngày
                </Badge>
              )}
              <span className="rounded-lg border border-border bg-surface-2/75 px-3 py-1.5 text-ink">
                <strong>
                  {roadmapTotals.done}/{roadmapTotals.total}
                </strong>{' '}
                việc lộ trình
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setWeeklyPulseOpen(true)}
              className="bg-surface shrink-0"
            >
              <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
              <span>Nhịp tuần</span>
            </Button>
          </div>
        }
      >
        <TabsList className="w-fit">
          <TabsTrigger value="plan">Kế hoạch &amp; Quỹ</TabsTrigger>
          <TabsTrigger value="journal">Nhật ký &amp; Chỉ tiêu tuần</TabsTrigger>
        </TabsList>
      </PageHeader>

      <TabsContent value="plan" className="space-y-5">
      <Card size="sm">
        <CardContent className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
          <strong className="font-semibold text-ink">Mục tiêu chính:</strong> {backboneGoal}
        </CardContent>
      </Card>

      {planCompleted && (
        <Card className="border-status-success/40 bg-status-success-soft/35">
          <CardContent className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-ink-secondary">
            <span>
              <strong className="text-status-success-fg">Hoàn tất chu kỳ 90 ngày</strong> (
              {formatVnFullDate(roadmapStartVn)} – {formatVnFullDate(roadmapEndDate)}). Bạn có thể
              đổi ngày bắt đầu khi sẵn sàng chạy chu kỳ tiếp theo.
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => startTransition(() => navigate('/settings'))}
              className="bg-surface text-ink shrink-0 min-h-9 sm:min-h-8 self-start sm:self-auto"
            >
              <Settings className="size-3.5" aria-hidden="true" />
              <span>Mở Cài đặt</span>
            </Button>
          </CardContent>
        </Card>
      )}

      {tracker.isLoading ? (
        <div className="space-y-6">
          <Skeleton className="h-52 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
      ) : tracker.isError ? (
        <ErrorState
          title="Không tải được dữ liệu Mục tiêu"
          onRetry={() => void tracker.refetch()}
        />
      ) : (
        <>
          <section aria-labelledby="goals-heatmap-heading">
            <RoadmapHeatmap state={state} todayVn={todayVn} />
          </section>

          <section aria-labelledby="goals-funds-heading">
            <FundsSection state={state} isReady={tracker.isReady} />
          </section>

          {/* SECTION 3: Mục tiêu theo giai đoạn */}
          <section aria-labelledby="stage-goals-heading" className="space-y-3">
            <h2
              id="stage-goals-heading"
              className="font-display text-2xl font-normal text-ink"
            >
              Mục tiêu theo giai đoạn
            </h2>

            <div className="space-y-2.5">
              {ROADMAP_STAGE_GOALS.map((stage) => {
                const isCurrent = stage.id === currentStageId;
                const isOpen = openStages.has(stage.id);
                const panelId = `stage-panel-${stage.id}`;

                return (
                  <Card
                    key={stage.id}
                    size="sm"
                    className={cn('min-w-0 py-0', isCurrent && 'border-accent/50')}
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
                            Hiện tại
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

          {/* SECTION 4: Việc từng tuần */}
          <section aria-labelledby="roadmap-weeks-heading" className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2
                id="roadmap-weeks-heading"
                className="font-display text-2xl font-normal text-ink"
              >
                Việc từng tuần
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Lọc việc lộ trình theo mảng"
                  className="flex flex-wrap items-center gap-1"
                >
                  {WEEK_FILTERS.map((flt) => {
                    const active = weekFilter === flt.id;
                    return (
                      <button
                        key={flt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectWeekFilter(flt.id)}
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-120 cursor-pointer min-h-8',
                          active
                            ? 'border-accent bg-accent text-accent-fg'
                            : 'border-border bg-surface text-ink-secondary hover:bg-surface-2 hover:text-ink'
                        )}
                      >
                        {flt.label}
                      </button>
                    );
                  })}
                </div>

                {allVisibleWeekNumbers.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={handleToggleExpandAll}
                    className="min-h-8 bg-surface shrink-0"
                  >
                    {allExpanded ? (
                      <>
                        <ChevronsDownUp className="size-3.5" aria-hidden="true" />
                        <span>Thu gọn</span>
                      </>
                    ) : (
                      <>
                        <ChevronsUpDown className="size-3.5" aria-hidden="true" />
                        <span>Mở tất cả</span>
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>

            {phasesWithWeeks.length === 0 ? (
              <EmptyState
                compact
                icon={<Filter className="size-4" />}
                title="Không có mục nào khớp bộ lọc"
                description="Tất cả việc thuộc bộ lọc này có thể đã hoàn thành."
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setWeekFilter('all')}
                  >
                    Xem tất cả
                  </Button>
                }
              />
            ) : (
              <div className="space-y-6">
                {phasesWithWeeks.map((phase) => (
                  <div key={phase.name} className="space-y-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-lg font-normal text-ink">{phase.name}</h3>
                      <span className="font-mono text-xs tabular-nums text-ink-muted">
                        {phase.phaseDone}/{phase.phaseTotal}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {phase.weeks.map((wk) => {
                        const isCurrent = wk.wn === currentRoadWeek;
                        const isOpen = openWeeks.has(wk.wn);
                        const allDone =
                          wk.doneCount === wk.allTasks.length && wk.allTasks.length > 0;
                        const panelId = `road-week-${wk.wn}`;

                        return (
                          <Card
                            key={wk.wn}
                            size="sm"
                            className={cn('min-w-0 py-0', isCurrent && 'border-accent/55')}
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
                                  {wk.doneCount}/{wk.allTasks.length}
                                </span>
                                {isCurrent && (
                                  <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                                    Tuần này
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
                                {wk.visibleTasks.map(({ taskId, tag, text, checked }) => {
                                  const pushed = addedToTasksIds.has(taskId);
                                  return (
                                    <div
                                      key={taskId}
                                      className="flex items-start justify-between gap-2.5 px-4 py-3 min-h-11 hover:bg-surface-2/50 transition-colors duration-120"
                                    >
                                      <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer">
                                        <Checkbox
                                          aria-label={`${tag}: ${text}`}
                                          checked={checked}
                                          onCheckedChange={(val) =>
                                            handleToggleRoadTask(taskId, Boolean(val))
                                          }
                                          className="mt-0.5 shrink-0"
                                        />
                                        <span className="flex flex-wrap items-baseline gap-2 min-w-0 flex-1 text-sm leading-snug">
                                          <span
                                            className={cn(
                                              'inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-xs font-medium shrink-0',
                                              tagToneClass(tag)
                                            )}
                                          >
                                            {tag}
                                          </span>
                                          <span
                                            className={cn(
                                              'min-w-0 break-words',
                                              checked ? 'line-through text-ink-muted' : 'text-ink'
                                            )}
                                          >
                                            {text}
                                          </span>
                                        </span>
                                      </label>

                                      {!checked && (
                                        <Button
                                          type="button"
                                          variant={pushed ? 'ghost' : 'outline'}
                                          size="xs"
                                          disabled={createTask.isPending || pushed}
                                          onClick={() =>
                                            handlePushToTasks(taskId, wk.label, tag, text)
                                          }
                                          aria-label={`Thêm "${text}" vào danh sách Việc hôm nay`}
                                          className={cn(
                                            'shrink-0 min-h-8 sm:min-h-7',
                                            pushed
                                              ? 'text-status-success-fg'
                                              : 'bg-surface text-ink-secondary hover:text-ink'
                                          )}
                                        >
                                          {pushed ? (
                                            <>
                                              <Check className="size-3.5" aria-hidden="true" />
                                              <span>Đã thêm</span>
                                            </>
                                          ) : (
                                            <>
                                              <Plus className="size-3.5" aria-hidden="true" />
                                              <span>Việc</span>
                                            </>
                                          )}
                                        </Button>
                                      )}
                                    </div>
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
            )}
          </section>
        </>
      )}
        </TabsContent>

        <TabsContent value="journal" className="space-y-5">
          <RoadmapDailyWeeklyPanel />
        </TabsContent>

        <WeeklyPulseSheet open={weeklyPulseOpen} onOpenChange={setWeeklyPulseOpen} />
    </Tabs>
  );
}
