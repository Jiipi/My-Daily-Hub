import React, { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import NumberFlow from '@number-flow/react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Briefcase,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Flame,
  Gamepad2,
  HardDrive,
  ListChecks,
  Minus,
  Moon,
  PiggyBank,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Star,
  Timer,
  Wrench
} from 'lucide-react';
import { toast } from 'sonner';
import { useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { api } from '@/lib/api';
import type { QuickCapturePrefill, QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
import { useCalendarRange } from '@/features/calendar/queries';
import { TodayTimelineCard } from '@/features/calendar/TodayTimelineCard';
import { RoadmapDailyWeeklyPanel } from '@/features/goals/RoadmapDailyWeeklyPanel';
import { getHabitColorMeta } from '@/features/habits/colors';
import { useHabitLogs, useHabits, useUpsertHabitLog } from '@/features/habits/queries';
import { usePreferences } from '@/features/preferences/queries';
import {
  useCreateTask,
  useDeleteMit,
  useFocusSessions,
  useMitsByDate,
  useProjects,
  useTasks,
  useToggleMit,
  useToggleTaskFocus,
  useUpdateTask
} from '@/features/tasks/queries';
import {
  readClassicLocalStorageSnapshot,
  usePutTrackerDoc,
  useTrackerDocs
} from '@/features/tracker/queries';
import { TrackerLoadGuard } from '@/features/tracker/TrackerLoadGuard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { RingProgress } from '@/components/ui/ring-progress';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-blocks';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { getCityConfig, resolveEffectiveLocation } from '../../../shared/city';
import {
  addDaysVn,
  formatDdMmVn,
  getEffectiveReviewDateVn,
  getVnDateParts
} from '../../../shared/date-vn';
import { parseVietnameseQuickAdd } from '../../../shared/nl-parse';
import { calWeekDays, dayOfWeekVn, getDayDoc } from '../../../shared/roadmap/logic';
import { WD_FULL } from '../../../shared/roadmap/plan';
import type { ConditionalAlertCard, Habit, PlannerTask, TaskRecurrenceRule } from '../../../shared/types';
import { TaskInspectorSheet } from '@/features/tasks/TaskInspectorSheet';
import { WeatherOutfitCard } from './WeatherOutfitCard';
import { WeeklyPulseSheet } from './WeeklyPulseSheet';

const RECURRENCE_SHORT_LABELS: Record<TaskRecurrenceRule, string> = {
  daily: 'Hằng ngày',
  weekdays: 'T2–T6',
  weekly: 'Hằng tuần',
  monthly: 'Hằng tháng'
};

function getVietnameseGreeting(hour: number): string {
  if (hour < 11) return 'Chào buổi sáng — chọn vài việc quan trọng nhất để bắt đầu nhẹ nhàng.';
  if (hour < 14) return 'Buổi trưa rồi — kiểm tra nhịp việc và nghỉ ngơi một chút nhé.';
  if (hour < 18) return 'Chào buổi chiều — tập trung hoàn tất những việc đang dang dở.';
  return 'Buổi tối rồi — tick nốt thói quen trong ngày và thả lỏng nhé.';
}

export function TodayPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { session: focusSession, startFocus, setZenOpen } = useFocusTimer();
  const outlet = useOutletContext<{
    openQuickCapture?: (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => void;
  } | null>();

  const todayVn = useTodayVn();
  const [clockTick, setClockTick] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockTick(Math.floor(Date.now() / 60_000));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const vnNow = useMemo(() => {
    void clockTick;
    return getVnDateParts();
  }, [clockTick]);

  const paramDate = searchParams.get('date');
  const selectedDate =
    paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate) ? paramDate : todayVn;
  const isToday = selectedDate === todayVn;

  const setDate = (next: string) => {
    if (next === todayVn) {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ date: next }, { replace: true });
    }
  };

  const { preferences } = usePreferences();
  const tracker = useTrackerDocs();
  const { state: trackerState, hasAnySqlData, isLoading: trackerLoading } = tracker;
  const putDoc = usePutTrackerDoc();

  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today', todayVn],
    queryFn: () => api.getTodayBriefing()
  });
  const dnaQuery = useQuery({
    queryKey: ['profile-dna'],
    queryFn: () => api.getProfileDna()
  });

  const dateMitsQuery = useMitsByDate(selectedDate, !isToday || !briefingQuery.data);
  const calendarQuery = useCalendarRange(selectedDate, selectedDate);
  const tasksQuery = useTasks();
  const projectsQuery = useProjects();
  const habitsQuery = useHabits(false);
  const focusSessionsQuery = useFocusSessions();
  const [showMutedEntertainmentAlerts, setShowMutedEntertainmentAlerts] = useState(false);

  const weekDaysRange = useMemo(() => calWeekDays(selectedDate), [selectedDate]);
  const habitLogsQuery = useHabitLogs(
    weekDaysRange[0] ?? selectedDate,
    weekDaysRange[6] ?? selectedDate
  );

  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const toggleMit = useToggleMit();
  const deleteMit = useDeleteMit();
  const upsertHabitLog = useUpsertHabitLog();

  const mitsForDate = useMemo(
    () =>
      dateMitsQuery.data?.mits ??
      (isToday ? briefingQuery.data?.mits ?? [] : []),
    [dateMitsQuery.data?.mits, isToday, briefingQuery.data?.mits]
  );

  const toggleTaskFocus = useToggleTaskFocus(selectedDate, mitsForDate);

  const [inlineTaskText, setInlineTaskText] = useState('');
  const [doneTasksOpen, setDoneTasksOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  // LocalStorage lt90:* auto-import detection (giữ nguyên parity với bản Classic)
  const localImportCandidate = useMemo(() => {
    if (trackerLoading || !tracker.isReady || hasAnySqlData) return null;
    return readClassicLocalStorageSnapshot();
  }, [trackerLoading, tracker.isReady, hasAnySqlData]);

  // Ghi chú cuối ngày (r1, r2, r3)
  const reviewTargetDate = useMemo(() => {
    void clockTick;
    return isToday ? getEffectiveReviewDateVn() : selectedDate;
  }, [clockTick, isToday, selectedDate]);

  const reviewDayDoc = useMemo(
    () => getDayDoc(trackerState, reviewTargetDate),
    [trackerState, reviewTargetDate]
  );
  const [r1, setR1] = useState(reviewDayDoc.r1);
  const [r2, setR2] = useState(reviewDayDoc.r2);
  const [r3, setR3] = useState(reviewDayDoc.r3);
  const reviewDirtyRef = useRef(false);

  useEffect(() => {
    if (!reviewDirtyRef.current) {
      setR1(reviewDayDoc.r1);
      setR2(reviewDayDoc.r2);
      setR3(reviewDayDoc.r3);
    }
  }, [reviewTargetDate, reviewDayDoc.r1, reviewDayDoc.r2, reviewDayDoc.r3]);

  const handleSaveDailyReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tracker.isReady) {
      toast.error('Dữ liệu chưa sẵn sàng.');
      return;
    }
    const base = getDayDoc(trackerState, reviewTargetDate);
    putDoc.mutate(
      {
        id: `d-${reviewTargetDate}`,
        data: {
          ...base,
          r1: r1.trim(),
          r2: r2.trim(),
          r3: r3.trim()
        }
      },
      {
        onSuccess: () => {
          reviewDirtyRef.current = false;
          toast.success('Đã lưu ghi chú cuối ngày');
        }
      }
    );
  };

  // Weather & Outfit mutations
  const showApiError = (fallback: string) => (err: unknown) => {
    if ((err as { status?: number })?.status !== 401) {
      toast.error(err instanceof Error ? err.message : fallback);
    }
  };

  const wearOutfitMutation = useMutation({
    mutationFn: ({
      itemIds,
      source
    }: {
      itemIds: string[];
      source: 'ai_pick' | 'deterministic_fallback';
    }) => api.wearOutfit(itemIds, source),
    onSuccess: (res) => {
      const washedCount = res.washedCount ?? 1;
      const washLabel = formatDdMmVn(res.washUntilDateVn);
      toast.success(
        washedCount > 0
          ? `Đã mặc bộ này · Khoá giặt đến ${washLabel}`
          : 'Đã ghi nhận mặc bộ này hôm nay',
        {
          duration: 6000,
          action: res.wearLogId
            ? {
                label: 'Hoàn tác',
                onClick: () => {
                  void api
                    .undoWearOutfit(res.wearLogId!)
                    .then(() => {
                      toast.success('Đã hoàn tác lượt mặc');
                      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
                      void queryClient.invalidateQueries({ queryKey: ['wardrobe'] });
                    })
                    .catch(() => {
                      toast.error('Không thể hoàn tác lượt mặc');
                    });
                }
              }
            : undefined
        }
      );
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['wardrobe'] });
    },
    onError: showApiError('Không thể ghi nhận set đồ')
  });

  const seedClosetMutation = useMutation({
    mutationFn: () => api.seedStarterWardrobe(),
    onSuccess: (res) => {
      toast.success(`Đã nạp ${res.count} món đồ mẫu`);
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['wardrobe'] });
    },
    onError: showApiError('Không thể nạp 10 món đồ mẫu')
  });

  const feedbackMutation = useMutation({
    mutationFn: api.sendFeedback,
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['memory'] });
      toast.success(vars.vote === 1 ? 'Đã lưu phản hồi hợp gu' : 'Đã hạ ưu tiên phối đồ này');
      if (vars.vote === -1) void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showApiError('Không thể gửi phản hồi')
  });

  const markServicedMutation = useMutation({
    mutationFn: (assetId: string) => api.markMaintenanceServiced(assetId),
    onSuccess: () => {
      toast.success('Đã ghi nhận bảo dưỡng');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['protection'] });
    },
    onError: showApiError('Không thể ghi nhận bảo dưỡng')
  });

  const resetWeatherOverrideMutation = useMutation({
    mutationFn: () => api.setWeatherPreset('live'),
    onSuccess: () => {
      toast.success('Đã quay lại thời tiết thật');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showApiError('Không thể tắt thời tiết giả lập')
  });

  const handleAlertAction = (card: ConditionalAlertCard) => {
    if (card.type === 'maintenance_due') {
      markServicedMutation.mutate(card.refId);
    } else if (card.type === 'game_deal') {
      startTransition(() => navigate('/wealth?tab=games'));
    } else if (card.type === 'cooling_expired') {
      startTransition(() => navigate('/wealth?tab=cooling'));
    } else if (card.type === 'retro_due') {
      if (!card.id.startsWith('alert-retro-day-') && card.refId) {
        startTransition(() =>
          navigate(`/content?retroIdeaId=${encodeURIComponent(card.refId)}#retro`)
        );
      } else {
        startTransition(() => navigate('/content#retro'));
      }
    } else if (card.type === 'genshin_resin') {
      startTransition(() => navigate('/genshin'));
    } else if (card.type === 'gdrive_quota') {
      startTransition(() => navigate('/drive'));
    } else if (card.type === 'cv_followup') {
      startTransition(() => navigate('/cv'));
    } else {
      startTransition(() => navigate('/wealth'));
    }
  };

  // Tasks + Focus (Trọng tâm) unified memos
  const allTasks = tasksQuery.data?.tasks ?? [];
  const projectMap = useMemo(
    () => new Map((projectsQuery.data?.projects ?? []).map((p) => [p.id, p.title])),
    [projectsQuery.data?.projects]
  );

  const mitByTaskId = useMemo(() => {
    const map = new Map<string, (typeof mitsForDate)[number]>();
    for (const m of mitsForDate) {
      if (m.taskId) map.set(m.taskId, m);
    }
    return map;
  }, [mitsForDate]);

  const dateTasks = useMemo(
    () =>
      allTasks.filter((t) => {
        if (t.status === 'archived') return false;
        const isFocused = mitByTaskId.has(t.id) || (isToday && t.mitSlot != null);
        if (isFocused) return true;
        const matchesDate =
          t.dueDateVn === selectedDate || t.scheduledStart?.startsWith(selectedDate);
        if (matchesDate) return true;
        if (!isToday || t.status !== 'todo') return false;
        const isOverdueDue = Boolean(t.dueDateVn && t.dueDateVn < todayVn);
        const isOverdueSched = Boolean(
          t.scheduledStart && t.scheduledStart.slice(0, 10) < todayVn
        );
        return isOverdueDue || isOverdueSched;
      }),
    [allTasks, mitByTaskId, isToday, selectedDate, todayVn]
  );

  const todoDateTasks = useMemo(
    () => dateTasks.filter((t) => t.status === 'todo'),
    [dateTasks]
  );
  const doneDateTasks = useMemo(
    () => dateTasks.filter((t) => t.status === 'done'),
    [dateTasks]
  );

  const focusedTodoTasks = useMemo(
    () =>
      todoDateTasks
        .filter((t) => mitByTaskId.has(t.id) || (isToday && t.mitSlot != null))
        .sort((a, b) => {
          const sa = mitByTaskId.get(a.id)?.slot ?? a.mitSlot ?? 99;
          const sb = mitByTaskId.get(b.id)?.slot ?? b.mitSlot ?? 99;
          return sa - sb;
        }),
    [todoDateTasks, mitByTaskId, isToday]
  );

  const regularTodoTasks = useMemo(
    () =>
      todoDateTasks.filter((t) => !(mitByTaskId.has(t.id) || (isToday && t.mitSlot != null))),
    [todoDateTasks, mitByTaskId, isToday]
  );

  const orphanMits = useMemo(() => {
    const taskIdSet = new Set(allTasks.map((t) => t.id));
    return mitsForDate.filter((m) => !m.taskId || !taskIdSet.has(m.taskId));
  }, [allTasks, mitsForDate]);

  const orphanTodoMits = useMemo(
    () => orphanMits.filter((m) => m.status !== 'done'),
    [orphanMits]
  );
  const orphanDoneMits = useMemo(
    () => orphanMits.filter((m) => m.status === 'done'),
    [orphanMits]
  );

  // Personal habits directly visible on Today
  const activeHabits = useMemo(
    () =>
      habitsQuery.habits
        .filter((h) => !h.archivedAt)
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)),
    [habitsQuery.habits]
  );

  const habitLogValueMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of habitLogsQuery.logs) {
      if (log.value > 0) map.set(`${log.habitId}:${log.dateVn}`, log.value);
    }
    return map;
  }, [habitLogsQuery.logs]);

  const isHabitDoneOnDate = (habit: Habit, dateVn: string): boolean => {
    const needed = Math.max(1, habit.dailyTarget ?? 1);
    return (habitLogValueMap.get(`${habit.id}:${dateVn}`) ?? 0) >= needed;
  };

  const doneHabitsCount = useMemo(
    () => activeHabits.filter((h) => isHabitDoneOnDate(h, selectedDate)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeHabits, habitLogValueMap, selectedDate]
  );

  // Nhịp ngày trung thực: đếm trực tiếp từ Việc hôm nay + Thói quen cá nhân
  const totalTasksCount = dateTasks.length + orphanMits.length;
  const doneTasksCount = doneDateTasks.length + orphanDoneMits.length;
  const dailyPulseTotal = totalTasksCount + activeHabits.length;
  const dailyPulseDone = doneTasksCount + doneHabitsCount;
  const dailyPulsePct =
    dailyPulseTotal > 0 ? Math.min(100, Math.round((dailyPulseDone / dailyPulseTotal) * 100)) : 0;

  const streakCount = habitsQuery.activityStreakDays;

  const handleQuickAddTodayTask = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inlineTaskText.trim();
    if (!raw || createTask.isPending) return;
    const parsed = parseVietnameseQuickAdd(raw, selectedDate);
    if (!parsed.title) return;
    createTask.mutate(
      {
        title: parsed.title,
        dueDateVn: parsed.dueDateVn ?? selectedDate,
        scheduledStart: parsed.scheduledStart,
        scheduledEnd: parsed.scheduledEnd,
        priority: parsed.priority
      },
      {
        onSuccess: () => {
          setInlineTaskText('');
          toast.success(`Đã thêm "${parsed.title}"`);
        }
      }
    );
  };

  const handleToggleTaskDone = (task: PlannerTask) => {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    updateTask.mutate(
      { id: task.id, payload: { status: nextStatus } },
      {
        onSuccess: (res) => {
          if (nextStatus === 'done' && res.spawnedNextDueDateVn) {
            toast.info(`Đã tạo kỳ lặp tiếp theo vào ${formatDdMmVn(res.spawnedNextDueDateVn)}`);
          }
        }
      }
    );
    if (nextStatus === 'done') {
      toast.success(`Đã xong "${task.title}"`, {
        action: {
          label: 'Hoàn tác',
          onClick: () => updateTask.mutate({ id: task.id, payload: { status: 'todo' } })
        }
      });
    }
  };

  const handleToggleTaskSubtask = (task: PlannerTask, subtaskId: string) => {
    const nextSubtasks = (task.subtasks ?? []).map((s) =>
      s.id === subtaskId ? { ...s, done: !s.done } : s
    );
    updateTask.mutate({ id: task.id, payload: { subtasks: nextSubtasks } });
  };

  const handleDeferTaskToTomorrow = (task: PlannerTask) => {
    const tomorrowVn = addDaysVn(selectedDate, 1);
    updateTask.mutate(
      {
        id: task.id,
        payload: {
          dueDateVn: tomorrowVn,
          scheduledStart: null,
          scheduledEnd: null
        }
      },
      {
        onSuccess: () => {
          toast.success(`Đã dời "${task.title}" sang ngày mai`, {
            action: {
              label: 'Hoàn tác',
              onClick: () =>
                updateTask.mutate({
                  id: task.id,
                  payload: {
                    dueDateVn: task.dueDateVn,
                    scheduledStart: task.scheduledStart,
                    scheduledEnd: task.scheduledEnd
                  }
                })
            }
          });
        }
      }
    );
  };

  const b = briefingQuery.data;
  const resolvedDnaLoc = dnaQuery.data
    ? resolveEffectiveLocation(dnaQuery.data.climatePrefs)
    : null;
  const cityName =
    b?.location?.name ??
    b?.cityName ??
    resolvedDnaLoc?.name ??
    getCityConfig('danang').name;
  const locationSource = b?.location?.source ?? resolvedDnaLoc?.source;
  const dow = dayOfWeekVn(selectedDate);
  const allAlerts: ConditionalAlertCard[] = isToday ? b?.conditionalCards ?? [] : [];
  const deepWorkWindowStr = dnaQuery.data?.boundaries.deepWorkWindow ?? '08:30 - 11:30';
  const isInsideDeepWork = useMemo(() => {
    if (!isToday) return false;
    const match = deepWorkWindowStr.match(/(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})/);
    if (!match) return false;
    const nowHHmm = `${String(vnNow.hour).padStart(2, '0')}:${String(vnNow.minute).padStart(2, '0')}`;
    return nowHHmm >= match[1] && nowHHmm <= match[2];
  }, [isToday, deepWorkWindowStr, vnNow.hour, vnNow.minute]);

  const mutedAlerts = useMemo(
    () =>
      isInsideDeepWork
        ? allAlerts.filter((a) => a.type === 'genshin_resin' || a.type === 'game_deal')
        : [],
    [isInsideDeepWork, allAlerts]
  );
  const alerts = useMemo(() => {
    if (!isInsideDeepWork || showMutedEntertainmentAlerts) return allAlerts;
    return allAlerts.filter((a) => a.type !== 'genshin_resin' && a.type !== 'game_deal');
  }, [allAlerts, isInsideDeepWork, showMutedEntertainmentAlerts]);

  const todayFocusMinutes = focusSessionsQuery.data?.todayMinutes ?? 0;
  const focusMinutesLabel =
    todayFocusMinutes >= 60
      ? `${Math.floor(todayFocusMinutes / 60)}g ${todayFocusMinutes % 60}p`
      : `${todayFocusMinutes} phút`;
  const primaryFocusTarget = focusedTodoTasks[0] ?? regularTodoTasks[0] ?? null;
  const hasWrittenReview = Boolean(r1.trim() || r2.trim() || r3.trim());

  const alertVisual = (type: ConditionalAlertCard['type']) => {
    if (type === 'game_deal') {
      return {
        card: 'border-status-success/40 bg-status-success-soft/40',
        fg: 'text-status-success-fg',
        icon: <Gamepad2 className="size-3.5 text-status-success-fg shrink-0" aria-hidden="true" />
      };
    }
    if (type === 'cooling_expired') {
      return {
        card: 'border-accent/40 bg-accent-soft/45',
        fg: 'text-accent-soft-fg',
        icon: <PiggyBank className="size-3.5 text-accent shrink-0" aria-hidden="true" />
      };
    }
    if (type === 'maintenance_due') {
      return {
        card: 'border-status-warning/45 bg-status-warning-soft/45',
        fg: 'text-status-warning-fg',
        icon: <Wrench className="size-3.5 text-status-warning-fg shrink-0" aria-hidden="true" />
      };
    }
    if (type === 'genshin_resin') {
      return {
        card: 'border-status-warning/45 bg-status-warning-soft/40',
        fg: 'text-status-warning-fg',
        icon: <Flame className="size-3.5 text-status-warning-fg shrink-0" aria-hidden="true" />
      };
    }
    if (type === 'gdrive_quota') {
      return {
        card: 'border-status-danger/45 bg-status-danger-soft/40',
        fg: 'text-status-danger-fg',
        icon: <HardDrive className="size-3.5 text-status-danger-fg shrink-0" aria-hidden="true" />
      };
    }
    if (type === 'cv_followup') {
      return {
        card: 'border-status-warning/45 bg-status-warning-soft/40',
        fg: 'text-status-warning-fg',
        icon: <Briefcase className="size-3.5 text-status-warning-fg shrink-0" aria-hidden="true" />
      };
    }
    return {
      card: 'border-accent/35 bg-accent-soft/35',
      fg: 'text-accent-soft-fg',
      icon: <BellRing className="size-3.5 text-accent shrink-0" aria-hidden="true" />
    };
  };

  const [weeklyPulseOpen, setWeeklyPulseOpen] = useState(false);
  const [inspectingTaskId, setInspectingTaskId] = useState<string | null>(null);

  const inspectingTask = useMemo(
    () =>
      inspectingTaskId
        ? (tasksQuery.data?.tasks ?? []).find((t) => t.id === inspectingTaskId) ?? null
        : null,
    [tasksQuery.data?.tasks, inspectingTaskId]
  );

  const renderTaskRow = (task: PlannerTask, isFocused: boolean) => {
    const isDone = task.status === 'done';
    const isOverdue =
      !isDone &&
      ((task.dueDateVn && task.dueDateVn < todayVn) ||
        (!task.dueDateVn && task.scheduledStart && task.scheduledStart.slice(0, 10) < todayVn));
    const projectTitle = task.projectId ? projectMap.get(task.projectId) : undefined;
    const subtasks = task.subtasks ?? [];
    const subtasksDone = subtasks.filter((s) => s.done).length;
    const isFocusingNow = focusSession.active && focusSession.targetId === task.id;

    return (
      <div
        key={task.id}
        data-testid={`today-task-row-${task.id}`}
        className={cn(
          'group px-4 py-2.5 flex items-start gap-2.5 transition-colors',
          isFocused && !isDone
            ? 'border-l-2 border-l-accent bg-accent-soft/18 pl-3.5 hover:bg-accent-soft/28'
            : isDone
              ? 'bg-surface-2/25 hover:bg-surface-2/45'
              : 'hover:bg-surface-2/50'
        )}
      >
        <div className="pt-0.5 shrink-0">
          <Checkbox
            aria-label={`Hoàn thành việc ${task.title}`}
            checked={isDone}
            onCheckedChange={() => handleToggleTaskDone(task)}
          />
        </div>

        <div className="flex-1 min-w-0 py-0.5">
          <button
            type="button"
            onClick={() => setInspectingTaskId(task.id)}
            className={cn(
              'text-left text-sm font-medium leading-snug break-words cursor-pointer hover:text-accent transition-colors block w-full',
              isDone ? 'line-through text-ink-muted' : 'text-ink'
            )}
          >
            {task.title}
          </button>
          {(isFocused ||
            isOverdue ||
            projectTitle ||
            task.scheduledStart ||
            task.recurrenceRule ||
            subtasks.length > 0) && (
            <div className="flex items-center flex-wrap gap-1.5 mt-1 text-xs text-ink-muted">
              {isFocused && (
                <Badge
                  variant="outline"
                  className="text-xs h-5 px-1.5 font-medium border-accent/40 bg-accent-soft/75 text-accent-soft-fg"
                >
                  Trọng tâm
                </Badge>
              )}
              {isOverdue && (
                <Badge
                  variant="outline"
                  className="text-xs h-5 px-1.5 text-status-danger-fg bg-status-danger-soft border-status-danger/35"
                >
                  Quá hạn
                </Badge>
              )}
              {task.recurrenceRule && (
                <Badge
                  variant="outline"
                  className="text-xs h-5 px-1.5 gap-1 border-border bg-surface-2 text-ink-secondary"
                >
                  <Repeat className="size-2.5" aria-hidden="true" />
                  <span>{RECURRENCE_SHORT_LABELS[task.recurrenceRule]}</span>
                </Badge>
              )}
              {subtasks.length > 0 && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-ink-secondary">
                  <ListChecks className="size-3" aria-hidden="true" />
                  {subtasksDone}/{subtasks.length}
                </span>
              )}
              {projectTitle && (
                <Badge variant="outline" className="text-xs h-5 px-1.5">
                  {projectTitle}
                </Badge>
              )}
              {task.scheduledStart && task.scheduledEnd && (
                <span className="inline-flex items-center gap-1 font-mono text-accent">
                  <Clock className="size-3" aria-hidden="true" />
                  {task.scheduledStart.slice(11, 16)}–{task.scheduledEnd.slice(11, 16)}
                </span>
              )}
            </div>
          )}

          {!isDone && subtasks.length > 0 && (
            <div className="mt-1.5 space-y-1">
              {subtasks.map((st) => (
                <div key={st.id} className="flex items-center gap-2 text-xs">
                  <Checkbox
                    aria-label={`Bước con: ${st.title}`}
                    checked={st.done}
                    onCheckedChange={() => handleToggleTaskSubtask(task, st.id)}
                  />
                  <span
                    className={cn(
                      'min-w-0 truncate',
                      st.done ? 'line-through text-ink-muted' : 'text-ink-secondary'
                    )}
                  >
                    {st.title}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isDone && (
            <button
              type="button"
              onClick={() => startFocus({ label: task.title, minutes: 25, targetId: task.id })}
              aria-label={`Tập trung làm: ${task.title}`}
              title="Bắt đầu 25 phút tập trung cho việc này"
              className={cn(
                'min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer shrink-0',
                isFocusingNow
                  ? 'text-accent bg-accent-soft/85'
                  : 'text-ink-muted hover:text-accent hover:bg-surface-2'
              )}
            >
              <Timer className="size-4" aria-hidden="true" />
            </button>
          )}
          {(!isDone || isFocused) && (
            <button
              type="button"
              disabled={toggleTaskFocus.isPending}
              onClick={() => toggleTaskFocus.mutate(task)}
              aria-pressed={isFocused}
              aria-label={isFocused ? `Bỏ Trọng tâm: ${task.title}` : `Gắn Trọng tâm: ${task.title}`}
              title={isFocused ? 'Bỏ khỏi Trọng tâm hôm nay' : 'Gắn Trọng tâm hôm nay (tối đa 3)'}
              className={cn(
                'min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer shrink-0',
                isFocused
                  ? 'text-accent bg-accent-soft/75 hover:bg-accent-soft'
                  : 'text-ink-muted hover:text-accent hover:bg-surface-2'
              )}
            >
              <Star className={cn('size-4', isFocused && 'fill-current')} aria-hidden="true" />
            </button>
          )}
          {!isDone && (
            <button
              type="button"
              onClick={() => handleDeferTaskToTomorrow(task)}
              className="hidden sm:inline-flex items-center min-h-8 px-2 rounded-md border border-border bg-surface text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-2 cursor-pointer transition-colors"
              title="Dời sang ngày mai"
            >
              Dời mai
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <TrackerLoadGuard
        isError={tracker.isError}
        error={tracker.error}
        isFetching={tracker.isFetching}
        onRetry={() => void tracker.refetch()}
      />

      {/* Cảnh báo giả lập thời tiết */}
      {b && b.runtimeMode.weatherOverride !== 'live' && (
        <Card className="border-status-warning/45 bg-status-warning-soft/45">
          <CardContent className="py-2.5 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle
                className="size-4 text-status-warning-fg shrink-0"
                aria-hidden="true"
              />
              <p className="text-xs sm:text-sm font-medium text-status-warning-fg">
                Đang giả lập thời tiết ({b.climate.label}).
              </p>
            </div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={resetWeatherOverrideMutation.isPending}
              onClick={() => resetWeatherOverrideMutation.mutate()}
              className="shrink-0 bg-surface self-start sm:self-center"
            >
              Tắt giả lập
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Băng tự phát hiện dữ liệu Lộ trình 90 ngày cũ trong localStorage */}
      {localImportCandidate && (
        <Card className="border-accent/45 bg-accent-soft/45">
          <CardContent className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Database className="size-5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-ink">
                  Phát hiện dữ liệu Lộ trình 90 ngày trên trình duyệt (
                  {localImportCandidate.dayCount} ngày · {localImportCandidate.appCount} CV)
                </p>
                <p className="text-xs text-ink-secondary">
                  Nhập sang máy chủ để đồng bộ trên mọi thiết bị.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => startTransition(() => navigate('/settings#import'))}
              className="shrink-0"
            >
              <span>Xem trước &amp; Nhập</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Header gọn gàng: Ngày + Nhịp hôm nay + Chuỗi thực tế */}
      <PageHeader
        title={`${WD_FULL[dow]}, ${selectedDate.slice(8, 10)} tháng ${Number(selectedDate.slice(5, 7))}`}
        badge={
          <div className="inline-flex items-center gap-1.5 shrink-0">
            {!isToday && (
              <Button type="button" variant="outline" size="xs" onClick={() => setDate(todayVn)}>
                Hôm nay
              </Button>
            )}
            <div className="inline-flex items-center rounded-lg border border-border bg-surface-2/70 p-0.5">
              <button
                type="button"
                onClick={() => setDate(addDaysVn(selectedDate, -1))}
                aria-label="Ngày trước"
                className="min-h-9 min-w-9 sm:min-h-7 sm:min-w-7 inline-flex items-center justify-center rounded-md text-ink-secondary hover:text-ink hover:bg-surface transition-colors cursor-pointer"
              >
                <ChevronLeft className="size-4 sm:size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDate(addDaysVn(selectedDate, 1))}
                aria-label="Ngày sau"
                className="min-h-9 min-w-9 sm:min-h-7 sm:min-w-7 inline-flex items-center justify-center rounded-md text-ink-secondary hover:text-ink hover:bg-surface transition-colors cursor-pointer"
              >
                <ChevronRight className="size-4 sm:size-3.5" />
              </button>
            </div>
          </div>
        }
        description={
          isToday ? (b?.briefingHeadline || getVietnameseGreeting(vnNow.hour)) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <div
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-2/65 px-2.5 py-1.5"
              title={`Nhịp hôm nay: ${doneTasksCount}/${totalTasksCount} việc và ${doneHabitsCount}/${activeHabits.length} thói quen`}
            >
              <RingProgress
                value={dailyPulsePct}
                size={24}
                strokeWidth={3}
                tone={dailyPulsePct >= 100 && dailyPulseTotal > 0 ? 'success' : 'accent'}
                ariaLabel={`Nhịp hôm nay ${dailyPulsePct}%: ${dailyPulseDone} trên ${dailyPulseTotal} mục đã hoàn thành`}
              />
              <div className="leading-tight">
                <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                  {dailyPulseDone}/{dailyPulseTotal}
                </span>
                <span className="ml-1 text-xs text-ink-muted">Nhịp hôm nay</span>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-accent-soft/75 text-accent-soft-fg px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums">
              <Flame className="size-3.5 text-accent shrink-0" aria-hidden="true" />
              <NumberFlow value={streakCount} locales="vi-VN" />
              <span>ngày liên tiếp</span>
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
      />

      {/* Bento Hero 2.0: Thời tiết & Flat-Lay (Trái) · Deep Work & Nhịp Ngày (Phải) */}
      <section aria-label="Bản tin sáng và trọng tâm" className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-7 min-w-0">
          <WeatherOutfitCard
            briefing={b}
            isLoading={briefingQuery.isLoading}
            isError={briefingQuery.isError}
            cityName={cityName}
            locationSource={locationSource}
            heroMode
            onRetry={() => void briefingQuery.refetch()}
            onWearOutfit={(payload) => wearOutfitMutation.mutate(payload)}
            wearingOutfit={wearOutfitMutation.isPending}
            onSeedCloset={() => seedClosetMutation.mutate()}
            seedingCloset={seedClosetMutation.isPending}
            onFeedback={(payload) => feedbackMutation.mutate(payload)}
            sendingFeedback={feedbackMutation.isPending}
          />
        </div>

        <div className="xl:col-span-5 min-w-0">
          <Card variant="editorial" className="min-w-0 h-full py-0 gap-0 flex flex-col justify-between">
            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">
                      Khung Deep Work
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        'font-mono text-xs tabular-nums',
                        isInsideDeepWork
                          ? 'bg-accent-soft text-accent-soft-fg border-accent/35'
                          : 'bg-surface text-ink-secondary'
                      )}
                    >
                      {deepWorkWindowStr}
                    </Badge>
                  </div>
                  <p className="font-display text-2xl font-normal text-ink tabular-nums leading-tight">
                    {todayFocusMinutes > 0
                      ? `Đã tập trung ${focusMinutesLabel}`
                      : 'Sẵn sàng phiên tập trung'}
                  </p>
                </div>

                <RingProgress
                  value={dailyPulsePct}
                  size={44}
                  strokeWidth={4}
                  tone={dailyPulsePct >= 100 && dailyPulseTotal > 0 ? 'success' : 'accent'}
                  ariaLabel={`Tiến độ ngày ${dailyPulsePct}%`}
                />
              </div>

              <div className="rounded-lg border border-border bg-surface p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <span>Việc ưu tiên tiếp theo</span>
                  <span className="font-mono tabular-nums">
                    {doneTasksCount}/{totalTasksCount} việc · {doneHabitsCount}/{activeHabits.length} thói quen
                  </span>
                </div>
                <p className="text-sm font-medium text-ink line-clamp-1">
                  {focusSession.active
                    ? `Đang chạy: ${focusSession.label}`
                    : primaryFocusTarget
                      ? primaryFocusTarget.title
                      : 'Chưa ghim việc Trọng tâm — chọn 1 việc ở bảng dưới.'}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {focusSession.active ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setZenOpen(true)}
                      className="flex-1 min-h-9"
                    >
                      <Timer className="size-4" aria-hidden="true" />
                      <span>Mở không gian Zen</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        startFocus({
                          label: primaryFocusTarget?.title ?? 'Tập trung sâu 25 phút',
                          minutes: 25,
                          targetId: primaryFocusTarget?.id ?? null,
                          openZen: true
                        })
                      }
                      className="flex-1 min-h-9"
                    >
                      <Play className="size-3.5" aria-hidden="true" />
                      <span>Bắt đầu Zen Focus (25p)</span>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* Thông báo giải trí đang tạm ẩn trong khung giờ Deep Work */}
      {mutedAlerts.length > 0 && !showMutedEntertainmentAlerts && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-2/60 px-3 py-1.5 text-xs text-ink-muted">
          <span>
            Đã tạm ẩn {mutedAlerts.length} thông báo giải trí trong khung giờ Deep Work ({deepWorkWindowStr}).
          </span>
          <button
            type="button"
            onClick={() => setShowMutedEntertainmentAlerts(true)}
            className="font-medium text-accent hover:underline cursor-pointer shrink-0"
          >
            Xem
          </button>
        </div>
      )}

      {/* Cảnh báo thông minh (chỉ hiện khi có cảnh báo thực tế) */}
      {alerts.length > 0 && (
        <section aria-label="Cảnh báo cần chú ý" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {alerts.map((card) => {
            const vis = alertVisual(card.type);
            return (
              <div
                key={card.id}
                className={cn(
                  'rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2.5',
                  vis.card
                )}
              >
                <div className="flex items-start gap-2 min-w-0">
                  <span className="mt-0.5">{vis.icon}</span>
                  <div className="min-w-0">
                    <p className={cn('text-xs font-semibold truncate', vis.fg)}>{card.title}</p>
                    <p className="text-xs text-ink-secondary line-clamp-1">{card.subtitle}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => handleAlertAction(card)}
                  className="bg-surface text-ink shrink-0 min-h-8"
                >
                  {card.actionLabel}
                </Button>
              </div>
            );
          })}
        </section>
      )}

      {/* Lưới Hành động Chính 2 cột: Việc hôm nay hợp nhất (Trái) · Thói quen & Lịch hôm nay (Phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* CỘT TRÁI: Việc hôm nay (Hợp nhất Trọng tâm ★ + Việc trong ngày) */}
        <section aria-labelledby="today-tasks-heading" className="lg:col-span-7 min-w-0">
          <Card className="min-w-0 py-0 gap-0 overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-3 border-b border-border">
              <div className="flex items-center gap-2 min-w-0">
                <CardTitle id="today-tasks-heading" className="text-sm font-semibold">
                  Việc hôm nay
                </CardTitle>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                  {doneTasksCount}/{totalTasksCount}
                </span>
              </div>
              <button
                type="button"
                onClick={() => startTransition(() => navigate('/tasks'))}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer shrink-0 min-h-9 sm:min-h-0 px-1 transition-colors"
              >
                <span>Mở trang Việc</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            </CardHeader>

            {/* Thanh gõ nhanh việc hôm nay phẳng (Linear inline composer) */}
            <form
              onSubmit={handleQuickAddTodayTask}
              className="flex items-center gap-2 border-b border-border/75 bg-surface-2/25 px-3.5 py-2"
            >
              <Plus className="size-4 text-ink-muted shrink-0" aria-hidden="true" />
              <input
                aria-label="Thêm nhanh việc hôm nay"
                value={inlineTaskText}
                onChange={(e) => setInlineTaskText(e.target.value)}
                placeholder='Thêm nhanh việc… VD: "15h gửi báo cáo !2"'
                className="h-9 sm:h-8 flex-1 min-w-0 bg-transparent text-base sm:text-sm text-ink placeholder:text-ink-muted outline-none"
              />
              <Button
                type="submit"
                size="xs"
                disabled={createTask.isPending || !inlineTaskText.trim()}
                className="h-8 sm:h-7 px-2.5 shrink-0"
              >
                <span>Thêm</span>
              </Button>
            </form>

            <CardContent className="p-0">
              {tasksQuery.isLoading ? (
                <div className="p-3.5 space-y-2">
                  <Skeleton className="h-10 w-full rounded-lg" />
                  <Skeleton className="h-10 w-full rounded-lg" />
                </div>
              ) : tasksQuery.isError ? (
                <div className="p-3.5">
                  <ErrorState
                    compact
                    title="Không tải được danh sách việc"
                    onRetry={() => void tasksQuery.refetch()}
                  />
                </div>
              ) : (
                <div>
                  {/* Danh sách hairline không lồng hộp */}
                  {(focusedTodoTasks.length > 0 ||
                    orphanTodoMits.length > 0 ||
                    regularTodoTasks.length > 0) && (
                    <div className="divide-y divide-border/65">
                      {focusedTodoTasks.map((task) => renderTaskRow(task, true))}

                      {orphanTodoMits.map((mit) => (
                        <div
                          key={mit.id}
                          className="border-l-2 border-l-accent bg-accent-soft/18 pl-3.5 pr-4 py-2.5 flex items-center gap-2.5"
                        >
                          <Checkbox
                            aria-label={`Hoàn thành việc ${mit.title}`}
                            checked={mit.status === 'done'}
                            onCheckedChange={(val) =>
                              toggleMit.mutate({ id: mit.id, status: val ? 'done' : 'todo' })
                            }
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-ink truncate">{mit.title}</p>
                            <Badge
                              variant="outline"
                              className="mt-0.5 text-xs h-5 px-1.5 font-medium border-accent/40 bg-accent-soft/75 text-accent-soft-fg"
                            >
                              Trọng tâm
                            </Badge>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteMit.mutate({ id: mit.id, keepTask: true })}
                            aria-label={`Bỏ Trọng tâm: ${mit.title}`}
                            className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 rounded-md inline-flex items-center justify-center text-accent bg-accent-soft/75 hover:bg-accent-soft cursor-pointer shrink-0"
                          >
                            <Star className="size-4 fill-current" aria-hidden="true" />
                          </button>
                        </div>
                      ))}

                      {regularTodoTasks.map((task) => renderTaskRow(task, false))}
                    </div>
                  )}

                  {focusedTodoTasks.length === 0 &&
                    orphanTodoMits.length === 0 &&
                    regularTodoTasks.length === 0 && (
                      <div className="px-4 py-6 text-center space-y-1">
                        <p className="text-sm font-medium text-ink">
                          {doneTasksCount > 0
                            ? 'Tuyệt vời! Bạn đã xong hết việc hôm nay.'
                            : 'Chưa có việc nào cho hôm nay'}
                        </p>
                        <p className="text-xs text-ink-muted">
                          Gõ việc ngay ở ô phía trên, rồi bấm ★ để ghim tối đa 3 việc Trọng tâm.
                        </p>
                      </div>
                    )}

                  {/* Mục Đã xong thu gọn */}
                  {doneTasksCount > 0 && (
                    <div className="border-t border-border/75 bg-surface-2/15">
                      <button
                        type="button"
                        onClick={() => setDoneTasksOpen((o) => !o)}
                        aria-expanded={doneTasksOpen}
                        className="w-full px-4 py-2 inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer transition-colors"
                      >
                        <ChevronDown
                          className={cn(
                            'size-3.5 transition-transform duration-180',
                            !doneTasksOpen && '-rotate-90'
                          )}
                          aria-hidden="true"
                        />
                        <span>Đã xong ({doneTasksCount})</span>
                      </button>
                      {doneTasksOpen && (
                        <div className="divide-y divide-border/55 border-t border-border/55">
                          {doneDateTasks.map((task) =>
                            renderTaskRow(
                              task,
                              mitByTaskId.has(task.id) || (isToday && task.mitSlot != null)
                            )
                          )}
                          {orphanDoneMits.map((mit) => (
                            <div
                              key={mit.id}
                              className="px-4 py-2 flex items-center gap-2.5 bg-surface-2/25"
                            >
                              <Checkbox
                                aria-label={`Hoàn thành việc ${mit.title}`}
                                checked
                                onCheckedChange={() =>
                                  toggleMit.mutate({ id: mit.id, status: 'todo' })
                                }
                              />
                              <span className="flex-1 min-w-0 text-sm line-through text-ink-muted truncate">
                                {mit.title}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* CỘT PHẢI: Thói quen hôm nay (mở sẵn trực tiếp) + Dòng thời gian hôm nay */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          {/* Thẻ 1: Thói quen hôm nay — danh sách hairline 1 chạm */}
          <section aria-labelledby="today-habits-heading">
            <Card className="min-w-0 py-0 gap-0 overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-3 border-b border-border">
                <div className="flex items-center gap-2 min-w-0">
                  <CardTitle id="today-habits-heading" className="text-sm font-semibold">
                    Thói quen hôm nay
                  </CardTitle>
                  {activeHabits.length > 0 && (
                    <span
                      className={cn(
                        'font-mono text-xs tabular-nums px-1.5 py-0.5 rounded-md font-medium',
                        doneHabitsCount === activeHabits.length
                          ? 'bg-status-success-soft text-status-success-fg'
                          : 'bg-surface-2 text-ink-secondary'
                      )}
                    >
                      {doneHabitsCount}/{activeHabits.length}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => startTransition(() => navigate('/habits'))}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer shrink-0 min-h-9 sm:min-h-0 px-1 transition-colors"
                >
                  <span>Lịch tuần</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </button>
              </CardHeader>

              <CardContent className="p-0">
                {habitsQuery.isLoading ? (
                  <div className="p-3.5 space-y-2">
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                  </div>
                ) : habitsQuery.isError || habitLogsQuery.isError ? (
                  <div className="p-3.5">
                    <ErrorState
                      compact
                      title="Không tải được thói quen"
                      onRetry={() => {
                        void habitsQuery.refetch();
                        void habitLogsQuery.refetch();
                      }}
                    />
                  </div>
                ) : activeHabits.length === 0 ? (
                  <div className="px-4 py-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles className="size-4 text-accent shrink-0" aria-hidden="true" />
                      <p className="text-xs text-ink-secondary">
                        Tạo 2–3 thói quen nhỏ để tick mỗi ngày tại đây.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => startTransition(() => navigate('/habits'))}
                      className="bg-surface text-ink shrink-0 min-h-8"
                    >
                      + Tạo mới
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y divide-border/65">
                    {activeHabits.map((habit) => {
                      const dailyTarget = Math.max(1, habit.dailyTarget ?? 1);
                      const curVal = habitLogValueMap.get(`${habit.id}:${selectedDate}`) ?? 0;
                      const isDone = curVal >= dailyTarget;
                      const doneInWeek = weekDaysRange.filter((d) =>
                        isHabitDoneOnDate(habit, d)
                      ).length;
                      const habitStreak = habitsQuery.habitStreaks[habit.id] ?? 0;
                      const streakTitle =
                        habit.targetPerWeek < 7
                          ? `Chuỗi ${habitStreak} tuần liên tiếp`
                          : `Chuỗi ${habitStreak} ngày liên tiếp`;
                      const colorMeta = getHabitColorMeta(habit.color);

                      return (
                        <div
                          key={habit.id}
                          className={cn(
                            'px-4 py-2.5 min-h-11 flex items-center justify-between gap-2.5 transition-colors',
                            isDone
                              ? 'bg-status-success-soft/15 hover:bg-status-success-soft/25'
                              : 'hover:bg-surface-2/50'
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <Checkbox
                              aria-label={`Thói quen ${habit.name}`}
                              checked={isDone}
                              onCheckedChange={(val) =>
                                upsertHabitLog.mutate({
                                  habitId: habit.id,
                                  dateVn: selectedDate,
                                  value: val ? dailyTarget : 0
                                })
                              }
                            />
                            <span
                              className="size-2 rounded-full shrink-0"
                              style={{ backgroundColor: colorMeta.dotVar }}
                              aria-hidden="true"
                            />
                            <span
                              className={cn(
                                'text-sm font-medium truncate',
                                isDone ? 'line-through text-ink-muted' : 'text-ink'
                              )}
                            >
                              {habit.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono text-xs tabular-nums text-ink-muted">
                            {dailyTarget > 1 ? (
                              <div className="inline-flex items-center gap-1 rounded-md border border-border bg-surface p-0.5">
                                <button
                                  type="button"
                                  disabled={curVal <= 0}
                                  onClick={() =>
                                    upsertHabitLog.mutate({
                                      habitId: habit.id,
                                      dateVn: selectedDate,
                                      value: Math.max(0, curVal - 1)
                                    })
                                  }
                                  aria-label={`Giảm 1 ${habit.unitLabel ?? 'lượt'} cho ${habit.name}`}
                                  className="size-7 sm:size-6 rounded inline-flex items-center justify-center text-ink-secondary hover:bg-surface-2 hover:text-ink disabled:opacity-40 cursor-pointer"
                                >
                                  <Minus className="size-3" aria-hidden="true" />
                                </button>
                                <span
                                  className={cn(
                                    'px-1 text-xs font-semibold tabular-nums',
                                    isDone ? 'text-status-success-fg' : 'text-ink'
                                  )}
                                >
                                  {curVal}/{dailyTarget}
                                  {habit.unitLabel ? ` ${habit.unitLabel}` : ''}
                                </span>
                                <button
                                  type="button"
                                  disabled={curVal >= 100}
                                  onClick={() =>
                                    upsertHabitLog.mutate({
                                      habitId: habit.id,
                                      dateVn: selectedDate,
                                      value: Math.min(100, curVal + 1)
                                    })
                                  }
                                  aria-label={`Tăng 1 ${habit.unitLabel ?? 'lượt'} cho ${habit.name}`}
                                  className="size-7 sm:size-6 rounded inline-flex items-center justify-center text-accent hover:bg-accent-soft cursor-pointer"
                                >
                                  <Plus className="size-3" aria-hidden="true" />
                                </button>
                              </div>
                            ) : (
                              <>
                                {habitStreak > 0 && (
                                  <span
                                    className="inline-flex items-center gap-0.5 text-accent font-semibold"
                                    title={streakTitle}
                                  >
                                    <Flame className="size-3" aria-hidden="true" />
                                    {habitStreak}
                                  </span>
                                )}
                                <span>
                                  {doneInWeek}/{habit.targetPerWeek}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </section>

          {/* Thẻ 2: Dòng thời gian hôm nay (giữ đúng tiêu đề cho E2E, chỉ hiện lịch thật khi showTemplateSchedule=false) */}
          <TodayTimelineCard
            dateVn={selectedDate}
            items={calendarQuery.data?.items ?? []}
            loading={calendarQuery.isLoading}
            isError={calendarQuery.isError}
            onRetry={() => void calendarQuery.refetch()}
            trackerState={trackerState}
            showTemplateSchedule={preferences.showTemplateSchedule}
            deepWorkWindow={dnaQuery.data?.boundaries.deepWorkWindow}
            onAddEvent={() => {
              if (outlet?.openQuickCapture) {
                outlet.openQuickCapture('event', { eventDateVn: selectedDate });
              } else {
                startTransition(() => navigate('/calendar'));
              }
            }}
          />
        </div>
      </div>

      {/* Ghi chú cuối ngày gọn nhẹ (mặc định thu gọn 1 dòng) */}
      <Card className="min-w-0 py-0 overflow-hidden">
        <button
          type="button"
          onClick={() => setReviewOpen((o) => !o)}
          aria-expanded={reviewOpen}
          aria-controls="today-review-panel"
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-surface-2/60 transition-colors cursor-pointer min-h-11"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Moon className="size-4 text-accent shrink-0" aria-hidden="true" />
            <span className="text-sm font-semibold text-ink">Ghi chú cuối ngày</span>
            {hasWrittenReview && (
              <Badge
                variant="outline"
                className="text-xs bg-status-success-soft text-status-success-fg border-transparent gap-1"
              >
                <Check className="size-3" aria-hidden="true" />
                Đã ghi
              </Badge>
            )}
          </div>
          <ChevronDown
            className={cn(
              'size-4 text-ink-muted transition-transform duration-180 shrink-0',
              reviewOpen && 'rotate-180'
            )}
            aria-hidden="true"
          />
        </button>

        {reviewOpen && (
          <CardContent id="today-review-panel" className="border-t border-border pt-4 pb-4">
            <form onSubmit={handleSaveDailyReview} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="today-r1" className="text-xs text-ink-secondary">
                    Điểm tốt hôm nay
                  </Label>
                  <Textarea
                    id="today-r1"
                    rows={2}
                    value={r1}
                    onChange={(e) => {
                      reviewDirtyRef.current = true;
                      setR1(e.target.value);
                    }}
                    placeholder="Điều gì hôm nay bạn làm tốt?"
                    className="bg-bg text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="today-r2" className="text-xs text-ink-secondary">
                    Điều còn vướng
                  </Label>
                  <Textarea
                    id="today-r2"
                    rows={2}
                    value={r2}
                    onChange={(e) => {
                      reviewDirtyRef.current = true;
                      setR2(e.target.value);
                    }}
                    placeholder="Có gì cản trở nhịp của bạn?"
                    className="bg-bg text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="today-r3" className="text-xs text-ink-secondary">
                    1 điều chỉnh cho ngày mai
                  </Label>
                  <Textarea
                    id="today-r3"
                    rows={2}
                    value={r3}
                    onChange={(e) => {
                      reviewDirtyRef.current = true;
                      setR3(e.target.value);
                    }}
                    placeholder="Mai sẽ ưu tiên thay đổi gì?"
                    className="bg-bg text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={putDoc.isPending}>
                  Lưu ghi chú
                </Button>
              </div>
            </form>
          </CardContent>
        )}
      </Card>

      {/* Thẻ Nhật ký Lộ trình 90 ngày (chỉ hiện trên Hôm nay khi bật roadmapModeEnabled trong Mục tiêu / Cài đặt) */}
      {preferences.roadmapModeEnabled && (
        <section aria-label="Nhật ký Lộ trình 90 ngày">
          <RoadmapDailyWeeklyPanel compactDailyOnly initialDateVn={selectedDate} />
        </section>
      )}

      <TaskInspectorSheet
        task={inspectingTask}
        open={Boolean(inspectingTask)}
        onOpenChange={(open) => {
          if (!open) setInspectingTaskId(null);
        }}
      />

      <WeeklyPulseSheet open={weeklyPulseOpen} onOpenChange={setWeeklyPulseOpen} />
    </div>
  );
}
