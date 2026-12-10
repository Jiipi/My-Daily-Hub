import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import NumberFlow from '@number-flow/react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  CloudSun,
  Copy,
  Database,
  Dices,
  Flame,
  Minus,
  Plus,
  RefreshCw,
  Shirt,
  Sparkles,
  Sun,
  Target,
  ThumbsDown,
  ThumbsUp,
  Video,
  Wind
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatIdeaForGeminiNotebook } from '@/lib/youtube-suggest';
import type { QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
import { useCalendarRange } from '@/features/calendar/queries';
import { TodayTimelineCard } from '@/features/calendar/TodayTimelineCard';
import { useHabitLogs, useHabits, useUpsertHabitLog } from '@/features/habits/queries';
import { getHabitColorMeta } from '@/features/habits/colors';
import { usePreferences } from '@/features/preferences/queries';
import { MitBlock } from '@/features/tasks/MitBlock';
import {
  useMitsByDate,
  useProjects,
  useTasks,
  useUpdateTask,
  useUpsertMit
} from '@/features/tasks/queries';
import {
  getLastKnownTrackerUpdatedAt,
  readClassicLocalStorageSnapshot,
  usePutTrackerDoc,
  useTrackerDocs
} from '@/features/tracker/queries';
import { TrackerLoadGuard } from '@/features/tracker/TrackerLoadGuard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { useDirtyFormGuard, useTodayVn } from '@/lib/use-today-vn';
import { getCityConfig } from '../../../shared/city';
import {
  addDaysVn,
  formatDdMmVn,
  getEffectiveReviewDateVn,
  getVnDateParts
} from '../../../shared/date-vn';
import {
  appsOnDay,
  bedTimeOf,
  computeFundsState,
  computeStreak,
  computeWeekGoals,
  contentHoursOf,
  dayOfWeekVn,
  dayStatusLabel,
  formatDurationVi,
  formatNumberVi,
  getCvTargetForPlanWeek,
  getDayDoc,
  getRoadmapStartVn,
  idxOfPlanDay,
  isAfterPlan,
  isDefaultGrabDay,
  isGrabDay,
  isInPlan,
  isLateNight,
  langOfDay,
  parseThousandVndInput,
  roadWeekFor,
  streamLengthHours,
  thisWeekDays,
  weekOfPlanDay
} from '../../../shared/roadmap/logic';
import {
  ROADMAP_DAYS,
  ROADMAP_WEEK_TASKS,
  TRACKER_TRACKS,
  WD_FULL
} from '../../../shared/roadmap/plan';
import type { ConditionalAlertCard, TrackerDayDoc } from '../../../shared/types';

export function TodayPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const outlet = useOutletContext<{ openQuickCapture?: (tab?: QuickCaptureTab) => void } | null>();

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
  const dateMitsQuery = useMitsByDate(selectedDate, !isToday);
  const calendarQuery = useCalendarRange(selectedDate, selectedDate);
  const tasksQuery = useTasks();
  const projectsQuery = useProjects();
  const updateTask = useUpdateTask();
  const upsertMit = useUpsertMit();

  // Custom habits integrated right into Today's Tick card
  const habitsQuery = useHabits(false);
  const habitLogsQuery = useHabitLogs(selectedDate, selectedDate);
  const upsertHabitLog = useUpsertHabitLog();

  // Outfit switcher (Set 1 / 2 / 3), downvote reason picker & mobile alert collapse
  const [outfitIdx, setOutfitIdx] = useState(0);
  const [downvoteMenuOpen, setDownvoteMenuOpen] = useState(false);
  const [mobileAlertsOpen, setMobileAlertsOpen] = useState(false);

  // Quick evening entertainment pick
  const quickPickMutation = useMutation({
    mutationFn: api.pickEntertainmentItem,
    onSuccess: (res) => {
      if (res.item) {
        toast.success(`Chốt tối nay: ${res.item.title}`, {
          description: res.reason,
          action: {
            label: 'Mở Giải trí',
            onClick: () => startTransition(() => navigate('/wealth?tab=entertainment'))
          }
        });
      } else {
        toast.info(res.reason, {
          action: {
            label: 'Mở Giải trí',
            onClick: () => startTransition(() => navigate('/wealth?tab=entertainment'))
          }
        });
      }
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể chọn gợi ý giải trí');
      }
    }
  });

  const localImportCandidate = useMemo(() => {
    if (trackerLoading || !tracker.isReady || hasAnySqlData) return null;
    return readClassicLocalStorageSnapshot();
  }, [trackerLoading, tracker.isReady, hasAnySqlData]);

  // Quick CV state
  const [qcvOpen, setQcvOpen] = useState(false);
  const [qcvCompany, setQcvCompany] = useState('');
  const [qcvTrack, setQcvTrack] = useState<'web' | 'devops' | 'data' | 'ai'>('web');

  // Trước 04:00 sáng VN khi đang ở trang Hôm nay, Rà soát cuối ngày tự ghi cho ngày hôm trước
  const reviewTargetDate = useMemo(() => {
    void clockTick;
    return isToday ? getEffectiveReviewDateVn() : selectedDate;
  }, [clockTick, isToday, selectedDate]);
  const isLateNightReviewRollover = isToday && reviewTargetDate !== selectedDate;

  // Review & Money inputs (local state synced with tracker day doc, protected against clobbering)
  const dayDoc = getDayDoc(trackerState, selectedDate);
  const reviewDayDoc = getDayDoc(trackerState, reviewTargetDate);
  const [r1, setR1] = useState(reviewDayDoc.r1);
  const [r2, setR2] = useState(reviewDayDoc.r2);
  const [r3, setR3] = useState(reviewDayDoc.r3);
  const [reviewDirty, setReviewDirty] = useState(false);
  const [moneyInput, setMoneyInput] = useState(
    dayDoc.money ? String(Math.round(dayDoc.money / 1000)) : ''
  );
  const [moneyDirty, setMoneyDirty] = useState(false);

  // Weekly review (Chủ nhật & Thứ hai làm bù nếu tuần trước chưa làm)
  const showWeeklyReviewCard = Boolean(
    briefingQuery.data && (briefingQuery.data.showWeeklyReviewCard ?? briefingQuery.data.isSunday)
  );
  const [workedWell, setWorkedWell] = useState('');
  const [blockedBy, setBlockedBy] = useState('');
  const [changeOneThing, setChangeOneThing] = useState('');
  const [energyLevel, setEnergyLevel] = useState(4);
  const weeklyReviewDirtyRef = useRef(false);

  const savedWr = briefingQuery.data?.weeklyReview;
  const weeklyReviewDirty = Boolean(
    showWeeklyReviewCard &&
      isToday &&
      (workedWell !== (savedWr?.workedWell ?? '') ||
        blockedBy !== (savedWr?.blockedBy ?? '') ||
        changeOneThing !== (savedWr?.changeOneThing ?? '') ||
        energyLevel !== (savedWr?.energyLevel ?? 4))
  );
  weeklyReviewDirtyRef.current = weeklyReviewDirty;

  // Khoá tự nhảy ngày qua nửa đêm khi đang gõ dở rà soát, tiền để dành hoặc rà soát cuối tuần
  useDirtyFormGuard(reviewDirty || moneyDirty || weeklyReviewDirty);

  const reviewDirtyRef = useRef(false);
  const moneyDirtyRef = useRef(false);
  const activeReviewDateRef = useRef(reviewTargetDate);
  const activeMoneyDateRef = useRef(selectedDate);
  const trackerStateRef = useRef(trackerState);
  trackerStateRef.current = trackerState;
  const trackerReadyRef = useRef(tracker.isReady);
  trackerReadyRef.current = tracker.isReady;
  const putDocRef = useRef(putDoc);
  putDocRef.current = putDoc;
  // Lưu bản nháp theo từng ngày (Map) để sau 00:00 sửa Rà soát (hôm qua) và Tiền (hôm nay) không ghi đè lẫn nhau
  const pendingDraftsRef = useRef<Map<string, Partial<TrackerDayDoc>>>(new Map());
  const autoSaveTimerRef = useRef<number | null>(null);

  const flushPendingDraft = useCallback((useKeepalive = false, onlyDate?: string) => {
    if (!onlyDate && autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (!trackerReadyRef.current || pendingDraftsRef.current.size === 0) return;

    const entries: Array<[string, Partial<TrackerDayDoc>]> = [];
    if (onlyDate) {
      const patch = pendingDraftsRef.current.get(onlyDate);
      if (!patch) return;
      pendingDraftsRef.current.delete(onlyDate);
      entries.push([onlyDate, patch]);
      if (pendingDraftsRef.current.size === 0 && autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    } else {
      for (const entry of pendingDraftsRef.current.entries()) {
        entries.push(entry);
      }
      pendingDraftsRef.current.clear();
    }

    for (const [date, patch] of entries) {
      const hasReviewPatch = 'r1' in patch || 'r2' in patch || 'r3' in patch;
      const hasMoneyPatch = 'money' in patch;

      const docId = `d-${date}`;
      const merged: TrackerDayDoc = {
        ...(trackerStateRef.current.days[date] ?? {}),
        ...patch
      };

      if (useKeepalive) {
        const baseTs = getLastKnownTrackerUpdatedAt(docId);
        void fetch(`/api/tracker/docs/${encodeURIComponent(docId)}`, {
          method: 'PUT',
          credentials: 'same-origin',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            'X-Base-Updated-At': baseTs ?? 'NONE'
          },
          body: JSON.stringify({ data: merged })
        }).catch(() => {});
      } else {
        putDocRef.current.mutate(
          { id: docId, data: merged },
          {
            onSuccess: () => {
              if (pendingDraftsRef.current.has(date)) return;
              if (date === activeReviewDateRef.current && hasReviewPatch) {
                reviewDirtyRef.current = false;
                setReviewDirty(false);
              }
              if (date === activeMoneyDateRef.current && hasMoneyPatch) {
                moneyDirtyRef.current = false;
                setMoneyDirty(false);
              }
            }
          }
        );
      }
    }
  }, []);

  const scheduleDraftSave = useCallback(
    (date: string, patch: Partial<TrackerDayDoc>) => {
      const prev = pendingDraftsRef.current.get(date);
      pendingDraftsRef.current.set(date, prev ? { ...prev, ...patch } : patch);
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = window.setTimeout(() => {
        autoSaveTimerRef.current = null;
        flushPendingDraft(false);
      }, 650);
    },
    [flushPendingDraft]
  );

  // Flush unsaved review/money draft before switching dates, closing tab, or unmounting
  useEffect(() => {
    const onPageHide = () => flushPendingDraft(true);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      flushPendingDraft(true);
    };
  }, [flushPendingDraft]);

  useEffect(() => {
    if (activeReviewDateRef.current !== reviewTargetDate) {
      flushPendingDraft(false, activeReviewDateRef.current);
      activeReviewDateRef.current = reviewTargetDate;
      reviewDirtyRef.current = false;
      setReviewDirty(false);
    }
    if (!reviewDirtyRef.current) {
      setR1(reviewDayDoc.r1);
      setR2(reviewDayDoc.r2);
      setR3(reviewDayDoc.r3);
    }
  }, [reviewTargetDate, reviewDayDoc.r1, reviewDayDoc.r2, reviewDayDoc.r3, flushPendingDraft]);

  useEffect(() => {
    if (activeMoneyDateRef.current !== selectedDate) {
      flushPendingDraft(false, activeMoneyDateRef.current);
      activeMoneyDateRef.current = selectedDate;
      moneyDirtyRef.current = false;
      setMoneyDirty(false);
    }
    if (!moneyDirtyRef.current) {
      setMoneyInput(dayDoc.money ? String(Math.round(dayDoc.money / 1000)) : '');
    }
  }, [selectedDate, dayDoc.money, flushPendingDraft]);

  useEffect(() => {
    const wr = briefingQuery.data?.weeklyReview;
    if (wr && !weeklyReviewDirtyRef.current) {
      setWorkedWell(wr.workedWell);
      setBlockedBy(wr.blockedBy);
      setChangeOneThing(wr.changeOneThing);
      setEnergyLevel(wr.energyLevel);
    }
  }, [briefingQuery.data?.weeklyReview]);

  const guardTrackerReady = (): boolean => {
    if (!tracker.isReady) {
      toast.error(
        tracker.isLoading
          ? 'Đang tải dữ liệu Lộ trình — vui lòng chờ 1 giây trước khi ghi.'
          : 'Dữ liệu Lộ trình chưa tải được — đã khóa ghi đè để bảo vệ dữ liệu cũ.'
      );
      return false;
    }
    return true;
  };

  const saveDayPatch = (patch: Partial<TrackerDayDoc>) => {
    if (!guardTrackerReady()) return;
    const pendingForDate = pendingDraftsRef.current.get(selectedDate) ?? {};
    if (pendingDraftsRef.current.has(selectedDate)) {
      pendingDraftsRef.current.delete(selectedDate);
      if (pendingDraftsRef.current.size === 0 && autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    }
    const next: TrackerDayDoc = {
      ...(trackerState.days[selectedDate] ?? {}),
      ...pendingForDate,
      ...patch
    };
    putDoc.mutate({ id: `d-${selectedDate}`, data: next });
  };

  const handleToggleDayType = (want: 'grab' | 'free') => {
    if (!guardTrackerReady()) return;
    const isDef = (want === 'grab') === isDefaultGrabDay(trackerState, selectedDate);
    const next: TrackerDayDoc = { ...(trackerState.days[selectedDate] ?? {}) };
    if (isDef) delete next.type;
    else next.type = want;
    putDoc.mutate({ id: `d-${selectedDate}`, data: next });
    toast.success(want === 'grab' ? 'Đã chuyển sang ngày Chạy Grab' : 'Đã chuyển sang Ngày tự do');
  };

  const handleStep = (field: 'deep' | 'commit' | 'content' | 'vlong' | 'vshort', delta: number, max: number) => {
    if (!guardTrackerReady()) return;
    const curVal = Number(dayDoc[field]) || 0;
    const nextVal = Math.max(0, Math.min(max, Math.round((curVal + delta) * 2) / 2));
    saveDayPatch({ [field]: nextVal });
  };

  const handleSaveQuickCv = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardTrackerReady()) return;
    const co = qcvCompany.trim();
    if (!co) return;
    const nextList = [
      ...trackerState.apps.list,
      {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        co: co.slice(0, 120),
        role: '',
        track: qcvTrack,
        date: selectedDate,
        status: 'sent' as const
      }
    ];
    putDoc.mutate(
      { id: 'apps', data: { list: nextList } },
      {
        onSuccess: () => {
          toast.success(`Đã ghi CV ${co}`);
          setQcvCompany('');
          setQcvOpen(false);
        }
      }
    );
  };

  const showApiError = (fallback: string) => (err: unknown) => {
    if ((err as { status?: number })?.status !== 401) {
      toast.error(err instanceof Error ? err.message : fallback);
    }
  };

  const wearOutfitMutation = useMutation({
    mutationFn: ({ itemIds, source }: { itemIds: string[]; source: 'ai_pick' | 'deterministic_fallback' }) =>
      api.wearOutfit(itemIds, source),
    onSuccess: (res) => {
      const washLabel = formatDdMmVn(res.washUntilDateVn);
      toast.success(
        `Đã mặc set đồ · Khoá giặt áo quần đến ${washLabel} (giày & phụ kiện giữ sẵn sàng)`,
        {
          duration: 6000,
          action: res.wearLogId
            ? {
                label: 'Hoàn tác',
                onClick: () => {
                  void api
                    .undoWearOutfit(res.wearLogId!)
                    .then(() => {
                      toast.success('Đã hoàn tác lượt mặc set đồ');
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
    onError: showApiError('Không thể ghi nhận set đồ mặc hôm nay')
  });

  const seedClosetMutation = useMutation({
    mutationFn: () => api.seedStarterWardrobe(),
    onSuccess: (res) => {
      toast.success(`Đã nạp ${res.count} món đồ mẫu vào tủ`);
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['wardrobe'] });
    },
    onError: showApiError('Không thể nạp 10 món đồ mẫu')
  });

  const feedbackMutation = useMutation({
    mutationFn: api.sendFeedback,
    onSuccess: (_res, vars) => {
      setDownvoteMenuOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['memory'] });
      toast.success(
        vars.vote === 1
          ? 'Đã ghi nhớ gu phối đồ hợp hôm nay'
          : vars.reasonTag === 'too_hot'
            ? 'Đã ghi nhận hơi nóng/bí để AI ưu tiên vải thoáng hơn'
            : 'Đã hạ ưu tiên phối đồ này'
      );
      if (vars.vote === -1) void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showApiError('Không thể gửi phản hồi phối đồ')
  });

  const generateIdeaMutation = useMutation({
    mutationFn: api.generateContentBridge,
    onSuccess: () => {
      toast.success('Đã rút 3 góc mở bài mới ngay trên Hôm nay');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['content'] });
    },
    onError: showApiError('Không thể sinh ý tưởng nội dung')
  });

  const weeklyReviewMutation = useMutation({
    mutationFn: api.saveWeeklyReview,
    onSuccess: () => {
      weeklyReviewDirtyRef.current = false;
      toast.success('Đã lưu Rà soát Tuần');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showApiError('Không thể lưu Rà soát Tuần')
  });

  const markServicedMutation = useMutation({
    mutationFn: (assetId: string) => api.markMaintenanceServiced(assetId),
    onSuccess: () => {
      toast.success('Đã ghi nhận bảo dưỡng hôm nay');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['protection'] });
    },
    onError: showApiError('Không thể ghi nhận bảo dưỡng')
  });

  const resetWeatherOverrideMutation = useMutation({
    mutationFn: () => api.setWeatherPreset('live'),
    onSuccess: () => {
      toast.success('Đã tắt chế độ thời tiết giả lập — quay lại dữ liệu thật');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showApiError('Không thể tắt chế độ thời tiết giả lập')
  });

  const markIdeaCopiedMutation = useMutation({
    mutationFn: (ideaId: string) => api.markIdeaCopiedToStudio(ideaId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['content'] });
    },
    onError: showApiError('Không thể cập nhật trạng thái dàn ý')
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
    } else {
      startTransition(() => navigate('/wealth'));
    }
  };

  const b = briefingQuery.data;
  const cityName =
    b?.cityName ??
    (dnaQuery.data ? getCityConfig(dnaQuery.data.climatePrefs.city).name : 'Đà Nẵng');
  const allTasks = tasksQuery.data?.tasks ?? [];
  const todayTasks = useMemo(
    () =>
      allTasks.filter((t) => {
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
    [allTasks, selectedDate, isToday, todayVn]
  );
  const activeProjects = useMemo(
    () => (projectsQuery.data?.projects ?? []).filter((p) => p.status === 'active'),
    [projectsQuery.data?.projects]
  );

  // MITs khớp chính xác với ngày đang chọn (?date=...) thay vì luôn đè vào hôm nay
  const mitsLoading = isToday ? briefingQuery.isLoading : dateMitsQuery.isLoading;
  const mitsError = isToday ? briefingQuery.isError : dateMitsQuery.isError;
  const refetchMits = () => {
    if (isToday) void briefingQuery.refetch();
    else void dateMitsQuery.refetch();
  };
  const mits = isToday ? (b?.mits ?? []) : (dateMitsQuery.data?.mits ?? []);

  // Lọc bỏ các việc đã gắn với MIT hôm nay để tránh lặp 2 lần trên trang Hôm nay
  const linkedMitTaskIds = useMemo(
    () => new Set(mits.map((m) => m.taskId).filter((id): id is string => Boolean(id))),
    [mits]
  );
  const visibleTodayTasks = useMemo(
    () => todayTasks.filter((t) => !linkedMitTaskIds.has(t.id)),
    [todayTasks, linkedMitTaskIds]
  );
  const overdueTasksList = useMemo(() => {
    if (!isToday) return [];
    return visibleTodayTasks.filter(
      (t) =>
        t.status === 'todo' &&
        ((Boolean(t.dueDateVn) && t.dueDateVn! < todayVn) ||
          (Boolean(t.scheduledStart) && t.scheduledStart!.slice(0, 10) < todayVn))
    );
  }, [isToday, visibleTodayTasks, todayVn]);

  const handleMoveTaskToToday = (t: (typeof visibleTodayTasks)[number]) => {
    const clearPastSchedule = Boolean(t.scheduledStart && t.scheduledStart.slice(0, 10) < todayVn);
    updateTask.mutate(
      {
        id: t.id,
        payload: {
          dueDateVn: todayVn,
          ...(clearPastSchedule ? { scheduledStart: null, scheduledEnd: null } : {})
        }
      },
      {
        onSuccess: () => toast.success(`Đã dời "${t.title}" sang hôm nay`)
      }
    );
  };

  const [movingAllOverdue, setMovingAllOverdue] = useState(false);

  const handleMoveAllOverdueToToday = async () => {
    if (overdueTasksList.length === 0 || movingAllOverdue) return;
    const targets = overdueTasksList.slice();
    setMovingAllOverdue(true);
    try {
      const results = await Promise.allSettled(
        targets.map((t) => {
          const clearPastSchedule = Boolean(
            t.scheduledStart && t.scheduledStart.slice(0, 10) < todayVn
          );
          return api.updateTask(t.id, {
            dueDateVn: todayVn,
            ...(clearPastSchedule ? { scheduledStart: null, scheduledEnd: null } : {})
          });
        })
      );
      const succeeded = results.filter((r) => r.status === 'fulfilled').length;
      if (succeeded === targets.length) {
        toast.success(`Đã dời ${succeeded} việc quá hạn sang hôm nay`);
      } else if (succeeded > 0) {
        toast.warning(
          `Đã dời ${succeeded}/${targets.length} việc quá hạn — một số việc chưa cập nhật được`
        );
      } else {
        toast.error('Không thể dời toàn bộ việc quá hạn');
      }
    } finally {
      setMovingAllOverdue(false);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    }
  };

  const handleDropOverdueTask = (t: (typeof visibleTodayTasks)[number]) => {
    updateTask.mutate(
      { id: t.id, payload: { status: 'archived' } },
      {
        onSuccess: () => {
          toast.success(`Đã bỏ việc "${t.title}"`, {
            duration: 6000,
            action: {
              label: 'Hoàn tác',
              onClick: () => updateTask.mutate({ id: t.id, payload: { status: 'todo' } })
            }
          });
        }
      }
    );
  };

  // Kế hoạch sáng nay được viết từ tối hôm trước (r3)
  const yesterdayNextStep = useMemo(() => {
    const prevKey = addDaysVn(selectedDate, -1);
    return getDayDoc(trackerState, prevKey).r3.trim();
  }, [trackerState, selectedDate]);

  // Việc Lộ trình 90 ngày của tuần đang xem (đồng bộ trực tiếp với Mục tiêu -> Việc từng tuần)
  const roadmapStartVn = getRoadmapStartVn(trackerState);
  const inCurrentPlan = isInPlan(selectedDate, roadmapStartVn);
  const afterCurrentPlan = isAfterPlan(selectedDate, roadmapStartVn);
  const selectedPlanWeek = weekOfPlanDay(selectedDate, roadmapStartVn);
  const currentRoadWeekNum = inCurrentPlan ? roadWeekFor(selectedPlanWeek) : 1;
  const roadmapWeekItems = useMemo(() => {
    const rawTasks = ROADMAP_WEEK_TASKS[currentRoadWeekNum - 1] ?? [];
    return rawTasks.map(([tag, text], idx) => {
      const id = `w${currentRoadWeekNum}-${idx}`;
      return {
        id,
        tag,
        text,
        done: Boolean(trackerState.road.done[id])
      };
    });
  }, [currentRoadWeekNum, trackerState.road.done]);

  const handleToggleRoadItem = (taskId: string, checked: boolean) => {
    if (!guardTrackerReady()) return;
    const nextDone: Record<string, boolean> = { ...trackerState.road.done };
    if (checked) nextDone[taskId] = true;
    else delete nextDone[taskId];
    putDoc.mutate({ id: 'road', data: { done: nextDone } });
  };

  const canPromoteRoadToMit = !upsertMit.isPending && !mitsLoading && !mitsError;

  const handlePromoteRoadItemToMit = (tag: string, text: string) => {
    if (!canPromoteRoadToMit) return;
    const usedSlots = new Set(mits.map((m) => m.slot));
    const freeSlot = ([1, 2, 3] as const).find((s) => !usedSlots.has(s));
    if (!freeSlot) {
      toast.info('Đã đủ 3 MIT cho ngày này — hãy sửa hoặc hoàn thành bớt 1 MIT trước.');
      return;
    }
    upsertMit.mutate({
      slot: freeSlot,
      title: `[${tag}] ${text}`.slice(0, 160),
      dateVn: selectedDate,
      projectId: null,
      taskId: null,
      autoCreateTask: true
    });
  };

  // Thói quen cá nhân tick trực tiếp trên Hôm nay
  const customHabits = habitsQuery.habits;
  const doneHabitIdsOnDate = useMemo(() => {
    const set = new Set<string>();
    for (const log of habitLogsQuery.logs) {
      if (log.dateVn === selectedDate && log.value > 0) set.add(log.habitId);
    }
    return set;
  }, [habitLogsQuery.logs, selectedDate]);

  // Tóm tắt dữ liệu thật của tuần hiện tại cho Rà soát cuối tuần (Chủ nhật & Thứ hai làm bù)
  const sundayContextSummary = useMemo(() => {
    if (!showWeeklyReviewCard) return null;
    const refDate = b?.isSunday ? todayVn : addDaysVn(todayVn, -1);
    const pw = weekOfPlanDay(refDate, roadmapStartVn);
    const ks = thisWeekDays(refDate, roadmapStartVn);
    const groups = computeWeekGoals(trackerState, ks, getCvTargetForPlanWeek(pw));
    const lowest = groups
      .flatMap(([, ms]) => ms)
      .filter((m) => m.t > 0)
      .map((m) => ({ label: m.l, ratio: m.v / m.t, v: m.v, t: m.t, u: m.u }))
      .sort((a, b2) => a.ratio - b2.ratio)[0];
    const reviewedDays = ks.filter((k) => {
      const d = getDayDoc(trackerState, k);
      return Boolean(d.r1.trim() || d.r2.trim());
    }).length;
    return { lowest, reviewedDays, totalDays: ks.length };
  }, [showWeeklyReviewCard, b?.isSunday, todayVn, trackerState]);

  // Chúc mừng khi đã xong trọn vẹn trọng tâm hôm nay (không bị chặn bởi nợ cũ quá hạn)
  const nonOverdueTodayTasks = useMemo(
    () =>
      visibleTodayTasks.filter(
        (t) =>
          !(
            t.status === 'todo' &&
            ((Boolean(t.dueDateVn) && t.dueDateVn! < todayVn) ||
              (Boolean(t.scheduledStart) && t.scheduledStart!.slice(0, 10) < todayVn))
          )
      ),
    [visibleTodayTasks, todayVn]
  );
  const allTodayFocusDone =
    isToday &&
    !mitsLoading &&
    !mitsError &&
    (mits.length > 0 || nonOverdueTodayTasks.length > 0) &&
    mits.every((m) => m.status === 'done') &&
    nonOverdueTodayTasks.every((t) => t.status === 'done');

  const g = isGrabDay(trackerState, selectedDate);
  const late = isLateNight(trackerState, selectedDate);
  const bed = bedTimeOf(trackerState, selectedDate);
  const lang = langOfDay(trackerState, selectedDate);
  const statusInfo = dayStatusLabel(trackerState, selectedDate, todayVn);
  const streakCount = computeStreak(trackerState, todayVn);
  const cvCount = appsOnDay(trackerState, selectedDate);
  const contentHrs = contentHoursOf(trackerState, selectedDate, dayDoc);
  const funds = computeFundsState(trackerState);
  const planIdx = idxOfPlanDay(selectedDate, roadmapStartVn) + 1;
  const dow = dayOfWeekVn(selectedDate);

  const climateIcon =
    b?.climate.mode === 'heavy_rain' ? (
      <CloudRain className="size-5 text-accent" />
    ) : b?.climate.mode === 'extreme_heat' ? (
      <Sun className="size-5 text-status-warning" />
    ) : b?.climate.mode === 'cool_humid' ? (
      <Wind className="size-5 text-accent" />
    ) : (
      <CloudSun className="size-5 text-status-warning" />
    );

  const parsedMoneyVnd = parseThousandVndInput(moneyInput);

  return (
    <div className="space-y-6">
      <TrackerLoadGuard
        isError={tracker.isError}
        error={tracker.error}
        isFetching={tracker.isFetching}
        onRetry={() => void tracker.refetch()}
      />

      {/* Cảnh báo rõ ràng khi đang quên bật thời tiết giả lập trong Công cụ nhà phát triển */}
      {b && b.runtimeMode.weatherOverride !== 'live' && (
        <Card className="border-status-warning/45 bg-status-warning-soft/45">
          <CardContent className="py-3 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="size-4 text-status-warning-fg shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-medium text-status-warning-fg">
                Đang dùng thời tiết giả lập ({b.climate.label}) — dữ liệu nhiệt độ và gợi ý phối đồ hiện không phải thời tiết thật.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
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

      {/* LocalStorage Auto-Import Banner */}
      {localImportCandidate && (
        <Card className="border-accent/45 bg-accent-soft/45">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Database className="size-5 text-accent shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-ink">
                  Phát hiện dữ liệu Lộ trình 90 ngày trên trình duyệt ({localImportCandidate.dayCount} ngày · {localImportCandidate.appCount} CV)
                </p>
                <p className="text-xs text-ink-secondary">
                  Dữ liệu trên máy chủ hiện đang trống. Chuyển ngay sang máy chủ để đồng bộ trên mọi thiết bị. Nếu cần lấy dữ liệu từ bản cũ, hãy mở{' '}
                  <a href="/classic" className="underline font-medium text-accent">
                    bản Lộ trình cũ
                  </a>{' '}
                  để kéo về trước.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => startTransition(() => navigate('/settings#import'))}
              className="shrink-0"
            >
              <span>Xem trước &amp; Nhập</span>
              <ArrowRight className="size-3.5" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Date Masthead */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
            <span>
              {inCurrentPlan
                ? `Ngày ${planIdx}/${ROADMAP_DAYS} · Tuần ${selectedPlanWeek}`
                : afterCurrentPlan
                  ? 'Lộ trình 90 ngày đã hoàn tất'
                  : vnNow.isoWeekVn}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 text-accent font-semibold">
              <Flame className="size-3.5" />
              <NumberFlow value={streakCount} /> ngày liên tiếp
            </span>
          </div>

          <div className="flex items-center justify-between sm:justify-start gap-2">
            <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-ink leading-tight min-w-0">
              {WD_FULL[dow]}, {selectedDate.slice(8, 10)} tháng {Number(selectedDate.slice(5, 7))}
            </h1>
            <div className="inline-flex items-center shrink-0 sm:rounded-md sm:border sm:border-border sm:bg-surface sm:p-0.5 sm:ml-1">
              <button
                type="button"
                onClick={() => setDate(addDaysVn(selectedDate, -1))}
                aria-label="Ngày trước"
                className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7 inline-flex items-center justify-center rounded-md text-ink-secondary hover:text-ink sm:hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <span className="size-8 sm:size-auto rounded-full sm:rounded-none border border-border sm:border-0 bg-surface sm:bg-transparent inline-flex items-center justify-center">
                  <ChevronLeft className="size-4 sm:size-3.5" />
                </span>
              </button>
              {!isToday && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setDate(todayVn)}
                  className="min-h-11 sm:min-h-7 px-2"
                >
                  Hôm nay
                </Button>
              )}
              <button
                type="button"
                onClick={() => setDate(addDaysVn(selectedDate, 1))}
                aria-label="Ngày sau"
                className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7 inline-flex items-center justify-center rounded-md text-ink-secondary hover:text-ink sm:hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <span className="size-8 sm:size-auto rounded-full sm:rounded-none border border-border sm:border-0 bg-surface sm:bg-transparent inline-flex items-center justify-center">
                  <ChevronRight className="size-4 sm:size-3.5" />
                </span>
              </button>
            </div>
          </div>

          {b?.briefingHeadline && isToday && (
            <div className="flex flex-wrap items-center gap-2 max-w-2xl">
              <p className="text-sm text-ink-secondary">{b.briefingHeadline}</p>
              {!b.runtimeMode.aiLive && (
                <Badge
                  variant="outline"
                  className="text-[10px] text-status-warning-fg bg-status-warning-soft border-status-warning/30 shrink-0"
                >
                  Mẫu · chưa có AI
                </Badge>
              )}
            </div>
          )}
        </div>

        {/* Grab / Free segmented switch */}
        <div
          role="group"
          aria-label="Loại ngày"
          className="inline-flex rounded-md border border-border bg-surface-2 p-0.5 self-start sm:self-end shrink-0"
        >
          <button
            type="button"
            onClick={() => handleToggleDayType('grab')}
            aria-pressed={g}
            className={cn(
              'px-3 h-8 rounded-[6px] text-xs font-medium transition-colors cursor-pointer',
              g ? 'bg-accent text-accent-fg font-semibold' : 'text-ink-muted hover:text-ink'
            )}
          >
            Chạy Grab
          </button>
          <button
            type="button"
            onClick={() => handleToggleDayType('free')}
            aria-pressed={!g}
            className={cn(
              'px-3 h-8 rounded-[6px] text-xs font-medium transition-colors cursor-pointer',
              !g ? 'bg-accent text-accent-fg font-semibold' : 'text-ink-muted hover:text-ink'
            )}
          >
            Ngày tự do
          </button>
        </div>
      </section>

      {/* Calm Celebration Banner when ALL MITs & Today Tasks are completed */}
      {allTodayFocusDone && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          data-testid="today-celebration"
          className="rounded-[var(--radius-lg)] border border-status-success/40 bg-status-success-soft px-4 py-3 flex items-center gap-3 text-status-success-fg"
        >
          <div className="size-8 rounded-full bg-status-success text-accent-fg flex items-center justify-center shrink-0">
            <Check className="size-4" />
          </div>
          <div>
            <p className="text-sm font-semibold">Trọn vẹn toàn bộ trọng tâm hôm nay</p>
            <p className="text-xs opacity-90">
              Bạn đã hoàn tất tất cả MIT và việc trong ngày — hãy dành phần còn lại để nghỉ ngơi hoặc làm điều bạn thích.
            </p>
          </div>
        </motion.div>
      )}

      {/* Conditional Alerts: trên mobile gom thành 1 dải thu gọn để MIT luôn nằm ở màn hình đầu */}
      {b && b.conditionalCards.length > 0 && (
        <>
          <section
            aria-label="Nhắc việc cần chú ý"
            className="lg:hidden rounded-[var(--radius-lg)] border border-status-warning/40 bg-status-warning-soft/45 overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setMobileAlertsOpen((o) => !o)}
              aria-expanded={mobileAlertsOpen}
              className="w-full min-h-11 px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <BellRing className="size-4 text-status-warning-fg shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-status-warning-fg block leading-snug">
                    {b.conditionalCards.length} nhắc việc cần chú ý
                  </span>
                  <span className="text-[11px] text-ink-secondary block truncate">
                    {b.conditionalCards.map((c) => c.badgeText).join(' · ')}
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-status-warning-fg shrink-0">
                <span>{mobileAlertsOpen ? 'Thu gọn' : 'Xem'}</span>
                <ChevronDown
                  className={cn('size-4 transition-transform', mobileAlertsOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </span>
            </button>

            {mobileAlertsOpen && (
              <div className="border-t border-status-warning/30 divide-y divide-status-warning/25">
                {b.conditionalCards.map((card) => (
                  <div key={card.id} className="p-3.5 space-y-2 bg-surface/65">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-[11px] font-mono font-semibold text-status-warning-fg">
                        {card.badgeText}
                      </span>
                      <p className="text-sm font-semibold text-ink leading-snug break-words">
                        {card.title}
                      </p>
                      <p className="text-xs text-ink-secondary leading-relaxed break-words">
                        {card.subtitle}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void handleAlertAction(card)}
                      className="bg-surface min-h-9"
                    >
                      {card.actionLabel}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Nhắc việc cần chú ý" className="hidden lg:grid gap-3 lg:grid-cols-3">
            {b.conditionalCards.map((card) => (
              <Card key={card.id} className="border-status-warning/40 bg-status-warning-soft/45">
                <CardContent className="p-3.5 flex flex-col justify-between gap-2.5 h-full">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <BellRing className="size-3.5 text-status-warning-fg shrink-0" />
                      <span className="text-[11px] font-mono font-semibold text-status-warning-fg">
                        {card.badgeText}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-ink leading-snug line-clamp-2">
                      {card.title}
                    </p>
                    <p className="text-xs text-ink-secondary leading-relaxed line-clamp-2">
                      {card.subtitle}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => void handleAlertAction(card)}
                    className="self-start bg-surface"
                  >
                    {card.actionLabel}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </section>
        </>
      )}

      {/* Main Bento Grid: đồng nhất thứ tự trên desktop & mobile (MIT → Dòng thời gian → Thời tiết/Phối đồ → Việc trong ngày → Việc Lộ trình → Tick → Rà soát → Góc nội dung → Giải trí) */}
      <section className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-start">
        {/* Column 1 (7 cols on desktop): MIT → Dòng thời gian → Việc trong ngày → Việc Lộ trình → Rà soát cuối ngày */}
        <div className="contents lg:flex lg:flex-col lg:gap-4 lg:col-span-7 min-w-0">
          <div className="order-1 lg:order-none min-w-0">
            <MitBlock
              mits={mits}
              tasks={allTasks}
              activeProjects={activeProjects}
              dateVn={selectedDate}
              isToday={isToday}
              loading={mitsLoading}
              isError={mitsError}
              onRetry={refetchMits}
              yesterdayNextStep={yesterdayNextStep}
              roadmapSuggestions={
                inCurrentPlan
                  ? roadmapWeekItems
                      .filter((it) => !it.done)
                      .map(({ id, tag, text }) => ({ id, tag, text }))
                  : []
              }
            />
          </div>

          <div className="order-2 lg:order-none min-w-0">
            <TodayTimelineCard
              dateVn={selectedDate}
              items={calendarQuery.data?.items ?? []}
              loading={calendarQuery.isLoading}
              trackerState={trackerState}
              showTemplateSchedule={preferences.showTemplateSchedule}
              deepWorkWindow={dnaQuery.data?.boundaries.deepWorkWindow}
              onAddEvent={() => outlet?.openQuickCapture?.('event')}
            />
          </div>

          {/* Today's scheduled/due + overdue tasks (không lặp lại việc đã gắn MIT) */}
          {visibleTodayTasks.length > 0 && (
            <Card className="order-4 lg:order-none min-w-0">
              <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="flex items-center gap-2 flex-wrap">
                    <span>Việc trong ngày ({visibleTodayTasks.length})</span>
                    {overdueTasksList.length > 0 && (
                      <Badge className="bg-status-danger-soft text-status-danger-fg border border-status-danger/30 text-[10px]">
                        {overdueTasksList.length} quá hạn
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription>Hoàn thành tại đây sẽ đồng bộ sang Lịch &amp; Việc</CardDescription>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {overdueTasksList.length > 0 && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={movingAllOverdue}
                      onClick={() => void handleMoveAllOverdueToToday()}
                      className="min-h-9 sm:min-h-7"
                    >
                      {movingAllOverdue ? 'Đang dời…' : 'Dời tất cả sang hôm nay'}
                    </Button>
                  )}
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => startTransition(() => navigate('/tasks'))}
                  >
                    Tất cả việc →
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {visibleTodayTasks.map((t) => {
                  const done = t.status === 'done';
                  const isOverdue =
                    !done &&
                    isToday &&
                    ((Boolean(t.dueDateVn) && t.dueDateVn! < todayVn) ||
                      (Boolean(t.scheduledStart) && t.scheduledStart!.slice(0, 10) < todayVn));
                  const overdueDateRaw =
                    t.dueDateVn && t.dueDateVn < todayVn
                      ? t.dueDateVn
                      : t.scheduledStart?.slice(0, 10);
                  return (
                    <div
                      key={t.id}
                      className={cn(
                        'rounded-lg border bg-bg px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2 text-sm',
                        isOverdue ? 'border-status-danger/40 bg-status-danger-soft/25' : 'border-border'
                      )}
                    >
                      <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer py-0.5 min-h-8">
                        <Checkbox
                          className="mt-0.5"
                          aria-label={`Hoàn thành ${t.title}`}
                          checked={done}
                          onCheckedChange={(v) =>
                            updateTask.mutate({ id: t.id, payload: { status: v ? 'done' : 'todo' } })
                          }
                        />
                        <span
                          className={cn(
                            'flex-1 line-clamp-2 break-words leading-snug',
                            done && 'line-through text-ink-muted'
                          )}
                        >
                          {t.title}
                        </span>
                      </label>
                      {(isOverdue || Boolean(t.scheduledStart)) && (
                        <div className="flex items-center gap-1.5 flex-wrap shrink-0 pl-7 sm:pl-0">
                          {isOverdue && (
                            <>
                              <Badge className="bg-status-danger-soft text-status-danger-fg border border-status-danger/30 text-[10px] shrink-0">
                                Quá hạn ({overdueDateRaw ? formatDdMmVn(overdueDateRaw) : ''})
                              </Badge>
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={updateTask.isPending}
                                onClick={() => handleMoveTaskToToday(t)}
                                className="bg-surface min-h-9 sm:min-h-7 text-[11px]"
                              >
                                Dời sang hôm nay
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                disabled={updateTask.isPending}
                                onClick={() => handleDropOverdueTask(t)}
                                className="text-ink-muted hover:text-status-danger-fg min-h-9 sm:min-h-7 text-[11px]"
                              >
                                Bỏ việc
                              </Button>
                            </>
                          )}
                          {t.scheduledStart && !isOverdue && (
                            <span className="font-mono text-xs text-ink-muted shrink-0">
                              {t.scheduledStart.slice(11, 16)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* Việc Lộ trình 90 ngày của tuần này (đồng bộ 2 chiều với trang Mục tiêu & đẩy 1 chạm sang MIT) */}
          {inCurrentPlan && roadmapWeekItems.length > 0 && (
            <Card className="order-5 lg:order-none min-w-0">
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Target className="size-4 text-accent shrink-0" aria-hidden="true" />
                    <span>
                      Việc Lộ trình tuần {currentRoadWeekNum} (
                      {roadmapWeekItems.filter((i) => i.done).length}/{roadmapWeekItems.length})
                    </span>
                  </CardTitle>
                  <CardDescription>
                    Đồng bộ trực tiếp với Mục tiêu · Bấm &ldquo;→ MIT&rdquo; để chốt làm trọng tâm hôm nay
                  </CardDescription>
                </div>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => startTransition(() => navigate('/goals'))}
                >
                  Mở Mục tiêu →
                </Button>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {roadmapWeekItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-border bg-bg px-3 py-2 flex items-center gap-2.5 text-xs"
                  >
                    <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer min-h-9 sm:min-h-6">
                      <Checkbox
                        aria-label={`Hoàn thành việc lộ trình: ${item.text}`}
                        checked={item.done}
                        onCheckedChange={(v) => handleToggleRoadItem(item.id, Boolean(v))}
                      />
                      <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                        {item.tag}
                      </Badge>
                      <span
                        className={cn(
                          'flex-1 min-w-0 break-words',
                          item.done ? 'line-through text-ink-muted' : 'text-ink'
                        )}
                      >
                        {item.text}
                      </span>
                    </label>
                    {!item.done && mits.length < 3 && (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={!canPromoteRoadToMit}
                        onClick={() => handlePromoteRoadItemToMit(item.tag, item.text)}
                        className="shrink-0 text-accent hover:bg-accent-soft min-h-11 sm:min-h-7 px-2.5 text-xs sm:text-[11px]"
                      >
                        → MIT
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Rà soát cuối ngày (r1-r3) — tự lưu ngầm sau 650ms khi đang gõ & khi đóng tab */}
          <Card className="order-7 lg:order-none min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 flex-wrap">
                <span>Rà soát cuối ngày</span>
                {isLateNightReviewRollover && (
                  <Badge variant="outline" className="font-mono text-[10px] text-accent">
                    Ghi cho {formatDdMmVn(reviewTargetDate)} (trước 04:00)
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>
                {g ? 'Ngày Grab: viết gọn 1 dòng trước khi ngủ (tự động lưu).' : 'Viết 1 dòng ngắn cho mỗi ô trước khi ngủ (tự động lưu).'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="today-r1" className="text-xs">Hôm nay làm được gì</Label>
                <Textarea
                  id="today-r1"
                  rows={2}
                  value={r1}
                  onChange={(e) => {
                    const val = e.target.value;
                    setR1(val);
                    reviewDirtyRef.current = true;
                    setReviewDirty(true);
                    if (tracker.isReady) {
                      scheduleDraftSave(reviewTargetDate, { r1: val });
                    }
                  }}
                  onBlur={() => {
                    if (reviewDirtyRef.current || r1 !== reviewDayDoc.r1) {
                      flushPendingDraft(false);
                    }
                  }}
                  placeholder="Ví dụ: viết xong README, gửi 2 CV"
                />
              </div>
              {!g && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="today-r2" className="text-xs">Vướng ở đâu</Label>
                    <Textarea
                      id="today-r2"
                      rows={2}
                      value={r2}
                      onChange={(e) => {
                        const val = e.target.value;
                        setR2(val);
                        reviewDirtyRef.current = true;
                        setReviewDirty(true);
                        if (tracker.isReady) {
                          scheduleDraftSave(reviewTargetDate, { r2: val });
                        }
                      }}
                      onBlur={() => {
                        if (reviewDirtyRef.current || r2 !== reviewDayDoc.r2) {
                          flushPendingDraft(false);
                        }
                      }}
                      placeholder="Ví dụ: chưa chốt lịch phỏng vấn"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="today-r3" className="text-xs">Sáng mai làm gì đầu tiên</Label>
                    <Textarea
                      id="today-r3"
                      rows={2}
                      value={r3}
                      onChange={(e) => {
                        const val = e.target.value;
                        setR3(val);
                        reviewDirtyRef.current = true;
                        setReviewDirty(true);
                        if (tracker.isReady) {
                          scheduleDraftSave(reviewTargetDate, { r3: val });
                        }
                      }}
                      onBlur={() => {
                        if (reviewDirtyRef.current || r3 !== reviewDayDoc.r3) {
                          flushPendingDraft(false);
                        }
                      }}
                      placeholder="Ví dụ: xử lý test API đầu tiên lúc 8:30"
                    />
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Rà soát cuối tuần (Chủ nhật & Thứ hai làm bù nếu tuần trước chưa làm) */}
          {showWeeklyReviewCard && isToday && b && (
            <Card className="order-8 lg:order-none min-w-0 border-accent/35">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 flex-wrap">
                  <span>Rà soát cuối tuần ({b.weeklyReviewWeekVn ?? b.isoWeekVn})</span>
                  {!b.isSunday && (
                    <Badge variant="outline" className="text-[10px]">
                      Làm bù tuần trước
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>3 câu hỏi nhanh dưới 2 phút cho tuần mới</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {sundayContextSummary && (
                  <div className="rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-xs text-ink-secondary space-y-0.5">
                    <p>
                      Tuần vừa rồi bạn đã ghi Rà soát cuối ngày{' '}
                      <strong className="text-ink font-mono">
                        {sundayContextSummary.reviewedDays}/{sundayContextSummary.totalDays}
                      </strong>{' '}
                      ngày.
                    </p>
                    {sundayContextSummary.lowest && sundayContextSummary.lowest.ratio < 1 && (
                      <p>
                        Chỉ số thấp nhất tuần:{' '}
                        <strong className="text-status-warning-fg">
                          {sundayContextSummary.lowest.label} (
                          {formatNumberVi(sundayContextSummary.lowest.v)}/
                          {sundayContextSummary.lowest.t}
                          {sundayContextSummary.lowest.u})
                        </strong>
                        .
                      </p>
                    )}
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!workedWell.trim() || !blockedBy.trim() || !changeOneThing.trim()) return;
                    weeklyReviewMutation.mutate({
                      weekVn: b.weeklyReviewWeekVn ?? b.isoWeekVn,
                      workedWell: workedWell.trim(),
                      blockedBy: blockedBy.trim(),
                      changeOneThing: changeOneThing.trim(),
                      energyLevel
                    });
                  }}
                  className="space-y-3"
                >
                  <div className="space-y-1">
                    <Label htmlFor="wr-well" className="text-xs">1. Tuần qua điều gì hiệu quả nhất?</Label>
                    <Input id="wr-well" value={workedWell} onChange={(e) => setWorkedWell(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="wr-block" className="text-xs">2. Điều gì làm bạn bị kẹt / mất sức?</Label>
                    <Input id="wr-block" value={blockedBy} onChange={(e) => setBlockedBy(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="wr-change" className="text-xs">3. Tuần tới đổi đúng 1 điều gì?</Label>
                    <Input id="wr-change" value={changeOneThing} onChange={(e) => setChangeOneThing(e.target.value)} />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-ink-muted mr-1">Năng lượng:</span>
                      {[1, 2, 3, 4, 5].map((lv) => (
                        <button
                          key={lv}
                          type="button"
                          onClick={() => setEnergyLevel(lv)}
                          aria-pressed={energyLevel === lv}
                          className={cn(
                            'size-7 rounded-md font-mono text-xs border cursor-pointer',
                            energyLevel === lv
                              ? 'bg-accent text-accent-fg border-accent font-semibold'
                              : 'bg-surface border-border text-ink-secondary'
                          )}
                        >
                          {lv}
                        </button>
                      ))}
                    </div>
                    <Button type="submit" size="sm" disabled={weeklyReviewMutation.isPending}>
                      Lưu rà soát
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Column 2 (5 cols on desktop): Thời tiết & Phối đồ (trên cùng ngang MIT) → Tick trong ngày → Góc nội dung → Giải trí */}
        <div className="contents lg:flex lg:flex-col lg:gap-4 lg:col-span-5 min-w-0">
          {/* Weather & Outfit */}
          <Card className="order-3 lg:order-none min-w-0">
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2">
                  {climateIcon}
                  <span className="truncate">
                    {briefingQuery.isError
                      ? `Thời tiết ${cityName}`
                      : (b?.climate.label ?? `Thời tiết ${cityName}`)}
                  </span>
                </CardTitle>
                <CardDescription>
                  {briefingQuery.isError
                    ? 'Không tải được dữ liệu thời tiết & bản tin sáng'
                    : b
                      ? `${cityName} · ${Math.round(b.weather.tempMinC)}–${Math.round(b.weather.tempMaxC)}°C · Mưa ${b.weather.maxRainProbPct}% · Ẩm ${b.weather.humidityPct}%`
                      : 'Đang tải thời tiết…'}
                </CardDescription>
              </div>
              {!briefingQuery.isError && (
                <span className="font-display text-2xl font-semibold tabular-nums text-ink shrink-0">
                  {b ? `${Math.round(b.weather.tempCurrentC)}°C` : '—'}
                </span>
              )}
            </CardHeader>

            <CardContent className="space-y-3">
              {briefingQuery.isLoading ? (
                <Skeleton className="h-24 w-full rounded-lg" />
              ) : briefingQuery.isError ? (
                <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/40 p-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-status-danger-fg">
                    Kết nối bản tin bị gián đoạn nên chưa hiển thị được nhiệt độ và gợi ý phối đồ.
                  </p>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => void briefingQuery.refetch()}
                    className="bg-surface text-ink min-h-9 sm:min-h-7"
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>Thử lại</span>
                  </Button>
                </div>
              ) : b ? (
                <>
                  <p className="text-xs text-ink-secondary leading-relaxed">{b.climate.summary}</p>
                  {b.calendarAlerts.map((al, i) => (
                    <div
                      key={i}
                      className="rounded-lg bg-status-warning-soft text-status-warning-fg px-3 py-2 text-xs flex items-start gap-2"
                    >
                      <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
                      <span>{al}</span>
                    </div>
                  ))}

                  {b.outfitPicks.length > 0 ? (
                    (() => {
                      const safeIdx = outfitIdx % b.outfitPicks.length;
                      const pick = b.outfitPicks[safeIdx];
                      const itemIds = pick.items.map((it) => it.id);
                      const outfitItemNames = pick.items.map((it) => it.name).join(' + ');
                      return (
                        <div className="rounded-xl border border-border bg-bg p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink truncate">{pick.title}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {b.outfitPicks.length > 1 && (
                                <div className="inline-flex items-center rounded border border-border bg-surface p-0.5 mr-1">
                                  <button
                                    type="button"
                                    aria-label="Set đồ trước"
                                    onClick={() => {
                                      setDownvoteMenuOpen(false);
                                      setOutfitIdx(
                                        (prev) => (prev - 1 + b.outfitPicks.length) % b.outfitPicks.length
                                      );
                                    }}
                                    className="min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                                  >
                                    <ChevronLeft className="size-3.5 sm:size-3" />
                                  </button>
                                  <span className="font-mono text-[10px] px-1 text-ink-secondary tabular-nums">
                                    {safeIdx + 1}/{b.outfitPicks.length}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label="Set đồ khác"
                                    onClick={() => {
                                      setDownvoteMenuOpen(false);
                                      setOutfitIdx((prev) => (prev + 1) % b.outfitPicks.length);
                                    }}
                                    className="min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                                  >
                                    <ChevronRight className="size-3.5 sm:size-3" />
                                  </button>
                                </div>
                              )}
                              <Badge variant="outline" className="text-[10px]">
                                {pick.isWornToday ? 'Đã mặc hôm nay' : pick.climateBadge}
                              </Badge>
                            </div>
                          </div>
                          <div className="flex gap-2 overflow-x-auto pb-1">
                            {pick.items.map((it) => (
                              <div key={it.id} className="w-16 shrink-0 text-center space-y-1">
                                <img
                                  src={it.imageUrl}
                                  alt={it.name}
                                  className="size-16 rounded-lg object-contain bg-surface-2 border border-border p-1"
                                />
                                <span className="text-[10px] text-ink-secondary line-clamp-1 block">
                                  {it.name}
                                </span>
                              </div>
                            ))}
                          </div>
                          <p className="text-[11px] text-ink-muted">{pick.reason}</p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <Button
                              size="xs"
                              className="flex-1 min-h-11 sm:min-h-8"
                              disabled={wearOutfitMutation.isPending || pick.isWornToday}
                              onClick={() =>
                                wearOutfitMutation.mutate({ itemIds, source: pick.source })
                              }
                            >
                              <Shirt className="size-3.5" />
                              <span>{pick.isWornToday ? 'Đã mặc set này' : 'Mặc set này'}</span>
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              disabled={generateIdeaMutation.isPending}
                              onClick={() =>
                                generateIdeaMutation.mutate({
                                  sourceType: 'outfit',
                                  sourceRefId: pick.id,
                                  sourceSummary: `Phối đồ ${b.climate.label} tại ${cityName}: ${outfitItemNames}`
                                })
                              }
                              className="min-h-11 sm:min-h-8"
                            >
                              <Sparkles className="size-3.5" />
                              <span>Tạo góc video</span>
                            </Button>
                            <Button
                              size="icon-xs"
                              variant="outline"
                              aria-label="Hợp gu hôm nay"
                              className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
                              onClick={() =>
                                feedbackMutation.mutate({
                                  domain: 'outfit',
                                  targetRefId: pick.id,
                                  vote: 1,
                                  reasonTag: 'used_now',
                                  context: { climateMode: b.climate.mode, itemIds }
                                })
                              }
                            >
                              <ThumbsUp className="size-3.5" />
                            </Button>
                            <Button
                              size="icon-xs"
                              variant={downvoteMenuOpen ? 'secondary' : 'outline'}
                              aria-label="Chưa hợp gu hôm nay"
                              aria-expanded={downvoteMenuOpen}
                              className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
                              onClick={() => setDownvoteMenuOpen((o) => !o)}
                            >
                              <ThumbsDown className="size-3.5" />
                            </Button>
                          </div>

                          {downvoteMenuOpen && (
                            <div className="rounded-lg border border-border bg-surface p-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                              <span className="text-ink-muted">Chưa ổn ở điểm nào?</span>
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  disabled={feedbackMutation.isPending}
                                  onClick={() =>
                                    feedbackMutation.mutate({
                                      domain: 'outfit',
                                      targetRefId: pick.id,
                                      vote: -1,
                                      reasonTag: 'too_hot',
                                      context: { climateMode: b.climate.mode, itemIds }
                                    })
                                  }
                                >
                                  Hơi nóng / bí
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  disabled={feedbackMutation.isPending}
                                  onClick={() =>
                                    feedbackMutation.mutate({
                                      domain: 'outfit',
                                      targetRefId: pick.id,
                                      vote: -1,
                                      reasonTag: 'wrong_style',
                                      context: { climateMode: b.climate.mode, itemIds }
                                    })
                                  }
                                >
                                  Chưa hợp gu
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <div className="rounded-lg border border-dashed border-border bg-surface-2/50 p-4 text-center space-y-2.5">
                      <p className="text-xs text-ink-secondary">
                        Chưa có món đồ sạch nào trong tủ đồ.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button
                          size="xs"
                          disabled={seedClosetMutation.isPending}
                          onClick={() => seedClosetMutation.mutate()}
                        >
                          Nạp 10 món mẫu
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => startTransition(() => navigate('/wardrobe'))}
                        >
                          Mở Tủ đồ
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </CardContent>
          </Card>

          {/* Day Status + Tick trong ngày */}
          <Card className="order-6 lg:order-none min-w-0">
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Tick trong ngày</CardTitle>
                <Badge
                  className={cn(
                    statusInfo.kind === 'full'
                      ? 'bg-status-success-soft text-status-success-fg'
                      : statusInfo.kind === 'min'
                        ? 'bg-accent-soft text-accent-soft-fg'
                        : 'bg-surface-2 text-ink-muted'
                  )}
                >
                  {statusInfo.title}
                </Badge>
              </div>
              <CardDescription>{statusInfo.subtitle}</CardDescription>
              {!g && (
                <div className="grid grid-cols-2 gap-2 pt-1 text-xs font-mono tabular-nums">
                  <div className="rounded-md bg-surface-2 px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-ink-muted">IT</span>
                    <span className="font-semibold text-ink">{formatNumberVi(dayDoc.deep)} / 3g</span>
                  </div>
                  <div className="rounded-md bg-surface-2 px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-ink-muted">Nội dung</span>
                    <span className="font-semibold text-ink">{formatNumberVi(contentHrs)} / 2g</span>
                  </div>
                </div>
              )}
            </CardHeader>

            <CardContent className="space-y-3 text-sm">
              {/* Wake */}
              <label className="flex items-center gap-2.5 py-1 cursor-pointer">
                <Checkbox
                  aria-label={g ? 'Dậy lúc 5:45' : 'Dậy lúc 7:30'}
                  checked={dayDoc.wake}
                  onCheckedChange={(v) => saveDayPatch({ wake: Boolean(v) })}
                />
                <div className="min-w-0">
                  <span className="font-medium text-ink block">
                    {g ? 'Dậy lúc 5:45' : 'Dậy lúc 7:30'}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {g ? 'Giãn cơ 10p, học 20p rồi chạy' : 'Vận động 10p trước khi mở điện thoại'}
                  </span>
                </div>
              </label>

              {/* IT Section */}
              <div className="pt-2 border-t border-border space-y-2.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-accent font-semibold">
                  IT
                </div>
                {!g && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink">Giờ IT</span>
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          aria-label="Bớt 30 phút IT"
                          className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                          onClick={() => handleStep('deep', -0.5, 12)}
                        >
                          <Minus className="size-3.5 sm:size-3" />
                        </Button>
                        <span className="font-mono text-xs tabular-nums w-14 text-center">
                          {formatDurationVi(dayDoc.deep)}
                        </span>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          aria-label="Thêm 30 phút IT"
                          className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                          onClick={() => handleStep('deep', 0.5, 12)}
                        >
                          <Plus className="size-3.5 sm:size-3" />
                        </Button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink">Commit</span>
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          aria-label="Bớt 1 commit"
                          className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                          onClick={() => handleStep('commit', -1, 50)}
                        >
                          <Minus className="size-3.5 sm:size-3" />
                        </Button>
                        <span className="font-mono text-xs tabular-nums w-14 text-center">
                          {dayDoc.commit}
                        </span>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          aria-label="Thêm 1 commit"
                          className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                          onClick={() => handleStep('commit', 1, 50)}
                        >
                          <Plus className="size-3.5 sm:size-3" />
                        </Button>
                      </div>
                    </div>
                  </>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink">
                    CV đã gửi: <strong className="font-mono">{cvCount}</strong>
                  </span>
                  <Button size="xs" variant="outline" onClick={() => setQcvOpen((o) => !o)}>
                    + Ghi CV
                  </Button>
                </div>

                {qcvOpen && (
                  <form
                    onSubmit={handleSaveQuickCv}
                    className="rounded-lg border border-border bg-bg p-2.5 space-y-2"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        aria-label="Tên công ty"
                        placeholder="Tên công ty"
                        value={qcvCompany}
                        onChange={(e) => setQcvCompany(e.target.value)}
                      />
                      <select
                        aria-label="Hướng ứng tuyển"
                        value={qcvTrack}
                        onChange={(e) =>
                          setQcvTrack(e.target.value as 'web' | 'devops' | 'data' | 'ai')
                        }
                        className="h-9 rounded-md border border-input bg-surface px-2 text-xs text-ink"
                      >
                        {Object.entries(TRACKER_TRACKS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <Button type="button" size="xs" variant="ghost" onClick={() => setQcvOpen(false)}>
                        Huỷ
                      </Button>
                      <Button type="submit" size="xs">
                        Lưu CV
                      </Button>
                    </div>
                  </form>
                )}
              </div>

              {/* Content Section */}
              <div className="pt-2 border-t border-border space-y-2.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-accent font-semibold">
                  Nội dung
                </div>
                {!g && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink">Giờ làm nội dung</span>
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          aria-label="Bớt 30 phút nội dung"
                          className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                          onClick={() => handleStep('content', -0.5, 14)}
                        >
                          <Minus className="size-3.5 sm:size-3" />
                        </Button>
                        <span className="font-mono text-xs tabular-nums w-14 text-center">
                          {formatDurationVi(dayDoc.content)}
                        </span>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          aria-label="Thêm 30 phút nội dung"
                          className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                          onClick={() => handleStep('content', 0.5, 14)}
                        >
                          <Plus className="size-3.5 sm:size-3" />
                        </Button>
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <Checkbox
                        aria-label="Đã stream"
                        checked={dayDoc.stream}
                        onCheckedChange={(v) => saveDayPatch({ stream: Boolean(v) })}
                      />
                      <div className="min-w-0">
                        <span className="font-medium text-ink block">Đã stream</span>
                        <span className="text-xs text-ink-muted">
                          {late ? '20:00–23:00' : '19:30–22:00'} · tự cộng{' '}
                          {formatDurationVi(streamLengthHours(trackerState, selectedDate))}
                        </span>
                      </div>
                    </label>
                  </>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-ink">Video dài / Short</span>
                  <div className="inline-flex items-center gap-2">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="outline"
                        aria-label="Bớt 1 video dài"
                        className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                        onClick={() => handleStep('vlong', -1, 5)}
                      >
                        <Minus className="size-3.5 sm:size-3" />
                      </Button>
                      <span className="font-mono text-xs tabular-nums w-8 text-center">
                        {dayDoc.vlong}D
                      </span>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="outline"
                        aria-label="Thêm 1 video dài"
                        className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                        onClick={() => handleStep('vlong', 1, 5)}
                      >
                        <Plus className="size-3.5 sm:size-3" />
                      </Button>
                    </div>
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="outline"
                        aria-label="Bớt 1 short"
                        className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                        onClick={() => handleStep('vshort', -1, 10)}
                      >
                        <Minus className="size-3.5 sm:size-3" />
                      </Button>
                      <span className="font-mono text-xs tabular-nums w-8 text-center">
                        {dayDoc.vshort}S
                      </span>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="outline"
                        aria-label="Thêm 1 short"
                        className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7"
                        onClick={() => handleStep('vshort', 1, 10)}
                      >
                        <Plus className="size-3.5 sm:size-3" />
                      </Button>
                    </div>
                  </div>
                </div>

                {g && (
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <Checkbox
                      aria-label="Chụp 1 tấm ảnh lúc dừng chờ khách"
                      checked={dayDoc.photo}
                      onCheckedChange={(v) => saveDayPatch({ photo: Boolean(v) })}
                    />
                    <span className="text-ink">Chụp 1 tấm ảnh lúc dừng chờ khách</span>
                  </label>
                )}
              </div>

              {/* Language + Health + Money */}
              <div className="pt-2 border-t border-border space-y-2.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-accent font-semibold">
                  Ngôn ngữ, Sức khỏe &amp; Tiền
                </div>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <Checkbox
                    aria-label={`20 phút tiếng ${lang}`}
                    checked={dayDoc.lang}
                    onCheckedChange={(v) => saveDayPatch({ lang: Boolean(v) })}
                  />
                  <span className="text-ink">
                    20 phút tiếng <strong>{lang}</strong>
                  </span>
                </label>

                {!g && (
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <Checkbox
                      aria-label="Gym (3 buổi/tuần)"
                      checked={dayDoc.gym}
                      onCheckedChange={(v) => saveDayPatch({ gym: Boolean(v) })}
                    />
                    <span className="text-ink">Gym (3 buổi/tuần)</span>
                  </label>
                )}

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Label htmlFor="today-money" className="text-sm font-normal text-ink">
                      Để dành hôm nay
                    </Label>
                    <p className="text-[11px] text-ink-muted truncate">
                      {funds.current ? `Dồn vào ${funds.current.name}` : 'Cả 3 quỹ đã đủ'}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <Input
                        id="today-money"
                        inputMode="numeric"
                        value={moneyInput}
                        onChange={(e) => {
                          const nextRaw = e.target.value.replace(/[^\d.,\s]/g, '');
                          moneyDirtyRef.current = true;
                          setMoneyInput(nextRaw);
                          setMoneyDirty(true);
                          if (tracker.isReady) {
                            scheduleDraftSave(selectedDate, {
                              money: parseThousandVndInput(nextRaw)
                            });
                          }
                        }}
                        onBlur={() => {
                          if (!moneyDirtyRef.current) return;
                          const vnd = parseThousandVndInput(moneyInput);
                          moneyDirtyRef.current = false;
                          setMoneyDirty(false);
                          setMoneyInput(vnd ? String(Math.round(vnd / 1000)) : '');
                          if (pendingDraftsRef.current.has(selectedDate)) {
                            flushPendingDraft(false, selectedDate);
                          } else if (vnd !== dayDoc.money) {
                            saveDayPatch({ money: vnd });
                          }
                        }}
                        placeholder="450"
                        className="w-24 h-8 text-right font-mono text-xs tabular-nums"
                      />
                      <span className="text-xs text-ink-muted">nghìn</span>
                    </div>
                    {parsedMoneyVnd > 0 && (
                      <span
                        data-testid="today-money-vnd-preview"
                        className="text-[11px] font-mono tabular-nums text-accent"
                      >
                        = {parsedMoneyVnd.toLocaleString('vi-VN')} đ
                      </span>
                    )}
                  </div>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <Checkbox
                    aria-label={`Lên giường trước ${bed}`}
                    checked={dayDoc.sleep}
                    onCheckedChange={(v) => saveDayPatch({ sleep: Boolean(v) })}
                  />
                  <span className="text-ink">Lên giường trước {bed}</span>
                </label>
              </div>

              {/* Thói quen cá nhân (đồng bộ trực tiếp từ trang Thói quen) */}
              {customHabits.length > 0 && (
                <div className="pt-2 border-t border-border space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-accent font-semibold">
                      Thói quen cá nhân ({doneHabitIdsOnDate.size}/{customHabits.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => startTransition(() => navigate('/habits'))}
                      className="text-[11px] text-ink-muted hover:text-accent cursor-pointer"
                    >
                      Quản lý →
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {customHabits.map((h) => {
                      const done = doneHabitIdsOnDate.has(h.id);
                      const colorMeta = getHabitColorMeta(h.color);
                      return (
                        <label
                          key={h.id}
                          className="flex items-center justify-between gap-2.5 py-0.5 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Checkbox
                              aria-label={`Thói quen ${h.name}`}
                              checked={done}
                              onCheckedChange={(v) =>
                                upsertHabitLog.mutate({
                                  habitId: h.id,
                                  dateVn: selectedDate,
                                  value: v ? 1 : 0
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
                                'text-sm truncate',
                                done ? 'line-through text-ink-muted' : 'text-ink'
                              )}
                            >
                              {h.name}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] text-ink-muted shrink-0">
                            {h.targetPerWeek}/tuần
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Góc nội dung hôm nay */}
          <Card className="order-9 lg:order-none min-w-0">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 flex-wrap">
                  <Video className="size-4 text-accent" />
                  <span>Góc nội dung hôm nay</span>
                  {b && !b.runtimeMode.aiLive && (
                    <Badge
                      variant="outline"
                      className="text-[10px] text-status-warning-fg bg-status-warning-soft border-status-warning/30"
                    >
                      Mẫu · chưa có AI
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>Đẩy thẳng sang Gemini Notebook / trang Nội dung</CardDescription>
              </div>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => startTransition(() => navigate('/content'))}
              >
                Mở Nội dung →
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {b?.todayContentSpotlight ? (
                <>
                  <p className="text-sm font-medium text-ink">
                    {b.todayContentSpotlight.hooks3s[0]}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Trụ cột: {b.todayContentSpotlight.pillar}
                  </p>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      const text = formatIdeaForGeminiNotebook(b.todayContentSpotlight!);
                      void navigator.clipboard?.writeText(text);
                      markIdeaCopiedMutation.mutate(b.todayContentSpotlight!.id);
                      toast.success('Đã sao chép dàn ý cho Gemini Notebook');
                    }}
                  >
                    <Copy className="size-3.5" />
                    <span>Sao chép dàn ý</span>
                  </Button>
                </>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-ink-muted">
                    Rút 3 câu mở bài 3 giây từ trải nghiệm hôm nay.
                  </p>
                  <Button
                    size="xs"
                    disabled={generateIdeaMutation.isPending}
                    onClick={() =>
                      generateIdeaMutation.mutate({
                        sourceType: 'custom',
                        sourceSummary:
                          b?.mits[0]?.title ||
                          `Một ngày ${g ? 'chạy Grab xen kẽ giữ nhịp mục tiêu' : 'tập trung IT và sáng tạo'} tại ${cityName}`
                      })
                    }
                  >
                    <Sparkles className="size-3.5" />
                    <span>Tạo góc video</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Chốt nhanh Giải trí buổi tối (hiện sau 19:00 hoặc khi đã xong hết trọng tâm hôm nay) */}
          {isToday && (vnNow.hour >= 19 || allTodayFocusDone) && (
            <Card className="order-10 lg:order-none min-w-0 border-accent/30 bg-accent-soft/15">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <div className="min-w-0">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Dices className="size-4 text-accent shrink-0" aria-hidden="true" />
                    <span>Tối nay xem / chơi gì?</span>
                  </CardTitle>
                  <CardDescription>Chốt nhanh 1 lựa chọn từ Danh sách giải trí (≤ 20 tựa)</CardDescription>
                </div>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => startTransition(() => navigate('/wealth?tab=entertainment'))}
                >
                  Mở Giải trí →
                </Button>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={quickPickMutation.isPending}
                  onClick={() =>
                    quickPickMutation.mutate({ durationBucket: '30m', moodTag: 'chill' })
                  }
                >
                  Chốt 30p · Thư giãn
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={quickPickMutation.isPending}
                  onClick={() =>
                    quickPickMutation.mutate({ durationBucket: '60m', moodTag: 'engaging' })
                  }
                >
                  Chốt 60p · Cuốn hút
                </Button>
                <Button
                  type="button"
                  size="xs"
                  onClick={() => startTransition(() => navigate('/wealth?tab=entertainment'))}
                >
                  Chọn tuỳ chỉnh
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}
