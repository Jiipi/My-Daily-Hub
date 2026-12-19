import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  TrendingDown,
  Wallet
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { usePutTrackerDoc, useTrackerDocs } from '@/features/tracker/queries';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import {
  appsOnDay,
  bedTimeOf,
  cellState,
  clampPlanWeek,
  computeFundsState,
  computeWeekGoals,
  contentHoursOf,
  dayOfWeekVn,
  dayStatus,
  dayStatusLabel,
  formatDurationVi,
  formatMoneyShort,
  formatNumberVi,
  formatVnShortDate,
  getCvTargetForPlanWeek,
  getDayDoc,
  getRoadmapStartVn,
  isDefaultGrabDay,
  isGrabDay,
  isLateNight,
  langOfDay,
  parseThousandVndInput,
  phaseOfWeek,
  planWeeksCount,
  streamLengthHours,
  weekDays,
  weekOfPlanDay,
  weekSlots,
  type CellStateKind
} from '../../../shared/roadmap/logic';
import {
  MONDAY_FIRST_ORDER,
  TRACKER_TRACKS,
  WD_FULL,
  WD_SHORT
} from '../../../shared/roadmap/plan';
import type { TrackerDayDoc } from '../../../shared/types';

const CELL_STATE_LABEL: Record<CellStateKind, string> = {
  full: 'Ngày đủ',
  min: 'Giữ chuỗi',
  miss: 'Bỏ lỡ',
  fut: 'Chưa tới'
};

interface RoadmapDailyWeeklyPanelProps {
  /** Khi bật trên trang Hôm nay, chỉ hiện phần Nhật ký ngày gọn gàng */
  compactDailyOnly?: boolean;
  /** Ngày đang xem (mặc định là hôm nay VN) */
  initialDateVn?: string;
}

export function RoadmapDailyWeeklyPanel({
  compactDailyOnly = false,
  initialDateVn
}: RoadmapDailyWeeklyPanelProps) {
  const todayVn = useTodayVn();
  const tracker = useTrackerDocs();
  const state = tracker.state;
  const putDoc = usePutTrackerDoc();

  const roadmapStartVn = getRoadmapStartVn(state);
  const totalPlanWeeks = planWeeksCount(roadmapStartVn);
  const currentPlanWeek = weekOfPlanDay(todayVn, roadmapStartVn);

  const [selectedDate, setSelectedDate] = useState<string>(initialDateVn ?? todayVn);
  const [selectedWeek, setSelectedWeek] = useState<number>(currentPlanWeek);

  useEffect(() => {
    if (initialDateVn) {
      setSelectedDate(initialDateVn);
    }
  }, [initialDateVn]);

  useEffect(() => {
    setSelectedWeek(weekOfPlanDay(selectedDate, roadmapStartVn));
  }, [roadmapStartVn, selectedDate]);

  const dayDoc = useMemo(() => getDayDoc(state, selectedDate), [state, selectedDate]);
  const g = isGrabDay(state, selectedDate);
  const late = isLateNight(state, selectedDate);
  const lang = langOfDay(state, selectedDate);
  const bed = bedTimeOf(state, selectedDate);
  const contentHrs = contentHoursOf(state, selectedDate);
  const statusInfo = dayStatusLabel(state, selectedDate, todayVn);
  const cvCount = appsOnDay(state, selectedDate);
  const funds = useMemo(() => computeFundsState(state), [state]);

  // Quick CV form state
  const [qcvOpen, setQcvOpen] = useState(false);
  const [qcvCompany, setQcvCompany] = useState('');
  const [qcvTrack, setQcvTrack] = useState<'web' | 'devops' | 'data' | 'ai'>('web');

  // Money input state (nghìn đồng) with dirty guard so >= 10M never divides by 1000 on repeat focus/blur
  const dayFundCreditVnd = Number(dayDoc.fundCredit) || 0;
  const initialDailyEarnVnd = Math.max(0, (Number(dayDoc.money) || 0) - dayFundCreditVnd);
  const [moneyInput, setMoneyInput] = useState<string>(
    initialDailyEarnVnd ? String(Math.round(initialDailyEarnVnd / 1000)) : ''
  );
  const moneyDirtyRef = useRef(false);
  const pendingDraftsRef = useRef<Map<string, Partial<TrackerDayDoc>>>(new Map());
  const draftTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const saveDayPatch = useCallback(
    (patch: Partial<TrackerDayDoc>, targetDate = selectedDate) => {
      if (!tracker.isReady) {
        toast.error('Dữ liệu Lộ trình chưa tải xong.');
        return;
      }
      const base = getDayDoc(stateRef.current, targetDate);
      putDoc.mutate({
        id: `d-${targetDate}`,
        data: { ...base, ...patch }
      });
    },
    [putDoc, selectedDate, tracker.isReady]
  );

  const flushPendingDraft = useCallback(
    (targetDate?: string) => {
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      const dates = targetDate
        ? pendingDraftsRef.current.has(targetDate)
          ? [targetDate]
          : []
        : Array.from(pendingDraftsRef.current.keys());
      for (const d of dates) {
        const patch = pendingDraftsRef.current.get(d);
        pendingDraftsRef.current.delete(d);
        if (patch && tracker.isReady) {
          saveDayPatch(patch, d);
        }
      }
    },
    [saveDayPatch, tracker.isReady]
  );

  const scheduleDraftSave = useCallback(
    (targetDate: string, patch: Partial<TrackerDayDoc>) => {
      const existing = pendingDraftsRef.current.get(targetDate) ?? {};
      pendingDraftsRef.current.set(targetDate, { ...existing, ...patch });
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
      }
      draftTimerRef.current = window.setTimeout(() => {
        draftTimerRef.current = null;
        flushPendingDraft(targetDate);
      }, 450);
    },
    [flushPendingDraft]
  );

  const flushPendingDraftRef = useRef(flushPendingDraft);
  useEffect(() => {
    flushPendingDraftRef.current = flushPendingDraft;
  }, [flushPendingDraft]);

  useEffect(() => {
    return () => {
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      if (pendingDraftsRef.current.size > 0) {
        flushPendingDraftRef.current();
      }
    };
  }, []);

  useEffect(() => {
    if (!moneyDirtyRef.current) {
      const creditVnd = Number(dayDoc.fundCredit) || 0;
      const dailyEarnVnd = Math.max(0, (Number(dayDoc.money) || 0) - creditVnd);
      setMoneyInput(dailyEarnVnd ? String(Math.round(dailyEarnVnd / 1000)) : '');
    }
  }, [selectedDate, dayDoc.money, dayDoc.fundCredit]);

  const handleToggleDayType = () => {
    const nextType: 'grab' | 'free' = g ? 'free' : 'grab';
    const defGrab = isDefaultGrabDay(state, selectedDate);
    const shouldClearOverride = (nextType === 'grab') === defGrab;
    saveDayPatch({ type: shouldClearOverride ? undefined : nextType });
  };

  const handleStep = (
    field: 'deep' | 'commit' | 'content' | 'vlong' | 'vshort',
    delta: number,
    max: number
  ) => {
    const current = Number(dayDoc[field]) || 0;
    const next = Math.max(0, Math.min(max, Math.round((current + delta) * 10) / 10));
    saveDayPatch({ [field]: next });
  };

  const handleSaveQuickCv = (e: React.FormEvent) => {
    e.preventDefault();
    const company = qcvCompany.trim();
    if (!company) {
      toast.error('Nhập tên công ty trước khi lưu CV.');
      return;
    }
    const nextList = [
      ...state.apps.list,
      {
        id: `app-${Date.now()}`,
        date: selectedDate,
        co: company.slice(0, 120),
        role: '',
        track: qcvTrack,
        status: 'sent' as const
      }
    ];
    putDoc.mutate(
      { id: 'apps', data: { list: nextList } },
      {
        onSuccess: () => {
          setQcvCompany('');
          setQcvOpen(false);
          toast.success(`Đã ghi CV gửi tới "${company}"`);
        }
      }
    );
  };

  const parsedMoneyVnd = parseThousandVndInput(moneyInput);

  // Weekly Roadmap Scorecard memos
  const slots = useMemo(
    () => weekSlots(selectedWeek, roadmapStartVn),
    [selectedWeek, roadmapStartVn]
  );
  const ks = useMemo(() => weekDays(selectedWeek, roadmapStartVn), [selectedWeek, roadmapStartVn]);

  const weekSummary = useMemo(() => {
    const n = ks.length;
    const freeCount = ks.filter((k) => !isGrabDay(state, k)).length;
    const grabCount = n - freeCount;
    const counted = ks.filter((k) => dayStatus(state, k) !== 'none').length;
    const isCurrentWeek = ks.includes(todayVn);
    const groups = computeWeekGoals(state, ks, getCvTargetForPlanWeek(selectedWeek));
    const savedVnd = ks.reduce((sum, k) => sum + (Number(getDayDoc(state, k).money) || 0), 0);

    const goals = groups
      .flatMap(([, ms]) => ms)
      .filter((m) => m.t > 0)
      .map((m) => ({ l: m.l, r: m.v / m.t }))
      .sort((a, b) => a.r - b.r);

    const left = ks.filter((k) => k > todayVn).length;
    let tip: string;
    let tipTone: 'neutral' | 'success' | 'warning';

    if (ks.length > 0 && ks[0] > todayVn) {
      tip = `Tuần ${selectedWeek} chưa bắt đầu.`;
      tipTone = 'neutral';
    } else if (!goals.length || goals[0].r >= 1) {
      tip = `Tuần ${selectedWeek} đã đạt đủ chỉ tiêu.`;
      tipTone = 'success';
    } else if (isCurrentWeek) {
      tip = `Thấp nhất: ${goals[0].l} · ${left ? `còn ${left} ngày.` : 'ngày cuối tuần.'}`;
      tipTone = 'warning';
    } else {
      tip = `Thấp nhất tuần ${selectedWeek}: ${goals[0].l}.`;
      tipTone = 'warning';
    }

    return { n, grabCount, counted, isCurrentWeek, groups, savedVnd, tip, tipTone };
  }, [ks, selectedWeek, state, todayVn]);

  if (tracker.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-48 w-full rounded-xl" />
        {!compactDailyOnly && <Skeleton className="h-64 w-full rounded-xl" />}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* PHẦN 1: Nhật ký ngày Lộ trình 90 ngày */}
      <Card className="min-w-0">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base">Nhật ký Lộ trình ngày</CardTitle>
              <Badge
                className={cn(
                  'text-xs',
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
            <p className="text-xs font-mono tabular-nums text-ink-muted">
              {WD_FULL[dayOfWeekVn(selectedDate)]}, {formatDdMmVn(selectedDate)}
              {!g
                ? ` · IT ${formatNumberVi(dayDoc.deep)}/3g · Nội dung ${formatNumberVi(contentHrs)}/2g`
                : ` · Ngoại ngữ ${dayDoc.lang ? '✓' : '—'} · CV ${cvCount}`}
              {dayDoc.money > 0 && ` · +${formatMoneyShort(dayDoc.money)}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!compactDailyOnly && (
              <div className="inline-flex items-center rounded-md border border-border bg-bg p-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Ngày trước"
                  onClick={() => {
                    flushPendingDraft(selectedDate);
                    moneyDirtyRef.current = false;
                    setSelectedDate((d) => addDaysVn(d, -1));
                  }}
                  className="min-h-8 min-w-8"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    flushPendingDraft(selectedDate);
                    moneyDirtyRef.current = false;
                    setSelectedDate(todayVn);
                  }}
                  className="px-2.5 text-xs min-h-8"
                >
                  Hôm nay
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Ngày sau"
                  onClick={() => {
                    flushPendingDraft(selectedDate);
                    moneyDirtyRef.current = false;
                    setSelectedDate((d) => addDaysVn(d, 1));
                  }}
                  className="min-h-8 min-w-8"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleToggleDayType}
              className="min-h-9 text-xs bg-bg"
            >
              {g ? 'Đang là: Chạy Grab' : 'Đang là: Ngày tự do'}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="border-t border-border pt-4 space-y-4 text-sm">
          <label className="flex items-center gap-2.5 py-0.5 cursor-pointer">
            <Checkbox
              aria-label={g ? 'Dậy lúc 5:45' : 'Dậy lúc 7:30'}
              checked={dayDoc.wake}
              onCheckedChange={(v) => saveDayPatch({ wake: Boolean(v) })}
            />
            <span className="font-medium text-ink">
              {g ? 'Dậy lúc 5:45' : 'Dậy lúc 7:30'}
            </span>
          </label>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Cột IT & Nội dung */}
            <div className="space-y-3 rounded-lg border border-border bg-bg/50 p-3.5">
              <div className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                IT &amp; Ứng tuyển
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
                        className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                        className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                        className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                        className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setQcvOpen((o) => !o)}
                  className="min-h-10 sm:min-h-8"
                >
                  + Ghi CV
                </Button>
              </div>

              {qcvOpen && (
                <form
                  onSubmit={handleSaveQuickCv}
                  className="rounded-lg border border-border bg-surface p-2.5 space-y-2"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input
                      aria-label="Tên công ty"
                      placeholder="Tên công ty"
                      value={qcvCompany}
                      onChange={(e) => setQcvCompany(e.target.value)}
                      className="h-10 sm:h-9"
                    />
                    <Select
                      aria-label="Hướng ứng tuyển"
                      value={qcvTrack}
                      onChange={(e) =>
                        setQcvTrack(e.target.value as 'web' | 'devops' | 'data' | 'ai')
                      }
                    >
                      {Object.entries(TRACKER_TRACKS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setQcvOpen(false)}
                    >
                      Huỷ
                    </Button>
                    <Button type="submit" size="sm">
                      Lưu CV
                    </Button>
                  </div>
                </form>
              )}

              <Separator />

              <div className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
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
                        className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                        className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                        {late ? '20:00–23:00' : '19:30–22:00'} (+
                        {formatDurationVi(streamLengthHours(state, selectedDate))})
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
                      className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                      className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                      className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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
                      className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7"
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

            {/* Cột Ngôn ngữ, Sức khỏe & Tiền */}
            <div className="space-y-3 rounded-lg border border-border bg-bg/50 p-3.5">
              <div className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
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

              <div className="flex items-start justify-between gap-2 pt-1">
                <div className="min-w-0">
                  <Label htmlFor="today-money" className="text-sm font-normal text-ink">
                    Để dành hôm nay
                  </Label>
                  <p className="text-xs text-ink-muted truncate">
                    {funds.current ? funds.current.name : 'Đã đủ 3 quỹ'}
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
                        if (tracker.isReady) {
                          scheduleDraftSave(selectedDate, {
                            money: Math.min(
                              10_000_000_000,
                              parseThousandVndInput(nextRaw) + dayFundCreditVnd
                            )
                          });
                        }
                      }}
                      onBlur={() => {
                        if (!moneyDirtyRef.current) return;
                        const vnd = parseThousandVndInput(moneyInput);
                        const totalMoneyVnd = Math.min(10_000_000_000, vnd + dayFundCreditVnd);
                        moneyDirtyRef.current = false;
                        setMoneyInput(vnd ? String(Math.round(vnd / 1000)) : '');
                        if (pendingDraftsRef.current.has(selectedDate)) {
                          flushPendingDraft(selectedDate);
                        } else if (totalMoneyVnd !== dayDoc.money) {
                          saveDayPatch({ money: totalMoneyVnd });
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
                      className="text-xs font-mono tabular-nums text-accent"
                    >
                      = {parsedMoneyVnd.toLocaleString('vi-VN')} đ
                    </span>
                  )}
                  {dayFundCreditVnd > 0 && (
                    <span className="text-xs font-mono tabular-nums text-status-success-fg">
                      + {dayFundCreditVnd.toLocaleString('vi-VN')} đ giữ ví / góp quỹ
                    </span>
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                <Checkbox
                  aria-label={`Lên giường trước ${bed}`}
                  checked={dayDoc.sleep}
                  onCheckedChange={(v) => saveDayPatch({ sleep: Boolean(v) })}
                />
                <span className="text-ink">Lên giường trước {bed}</span>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* PHẦN 2: Bảng tổng kết & chỉ tiêu Tuần Lộ trình (1..13) */}
      {!compactDailyOnly && (
        <Card className="min-w-0">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Tuần lộ trình trước"
                  disabled={selectedWeek <= 1}
                  onClick={() => setSelectedWeek((w) => clampPlanWeek(w - 1, roadmapStartVn))}
                  className="min-h-10 min-w-10 sm:size-9 shrink-0"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>

                <div className="min-w-0 px-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-xl sm:text-2xl font-normal text-ink">
                      Tuần {selectedWeek}/{totalPlanWeeks}
                    </h2>
                    {weekSummary.isCurrentWeek && (
                      <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                        Tuần này
                      </Badge>
                    )}
                  </div>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-mono tabular-nums text-ink-muted mt-0.5">
                    <span>{phaseOfWeek(selectedWeek)}</span>
                    {ks.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">
                          {formatVnShortDate(ks[0])} – {formatVnShortDate(ks[ks.length - 1])}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">
                      {weekSummary.counted}/{weekSummary.n} ngày
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{weekSummary.grabCount} Grab</span>
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Tuần lộ trình sau"
                  disabled={selectedWeek >= totalPlanWeeks}
                  onClick={() => setSelectedWeek((w) => clampPlanWeek(w + 1, roadmapStartVn))}
                  className="min-h-10 min-w-10 sm:size-9 shrink-0"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>

              {selectedWeek !== currentPlanWeek && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedWeek(currentPlanWeek)}
                  className="min-h-9"
                >
                  Tuần hiện tại
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* 7-day clickable strip selecting date for the Daily Log above */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {slots.map((dateKey, slotIdx) => {
                const weekdayIdx = MONDAY_FIRST_ORDER[slotIdx];
                if (!dateKey) {
                  return (
                    <div
                      key={`empty-${slotIdx}`}
                      aria-hidden="true"
                      className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-2/40 py-2 px-1 text-center min-h-18 sm:min-h-22"
                    >
                      <span className="text-xs font-mono text-ink-muted">
                        {WD_SHORT[weekdayIdx]}
                      </span>
                      <span className="text-xs text-ink-muted mt-1">—</span>
                    </div>
                  );
                }

                const st = cellState(state, dateKey, todayVn);
                const grab = isGrabDay(state, dateKey);
                const isSelected = dateKey === selectedDate;
                const dayNum = Number(dateKey.slice(8, 10));
                const dow = dayOfWeekVn(dateKey);

                const stateClasses =
                  st === 'full'
                    ? 'bg-accent text-accent-fg border-accent hover:bg-accent-hover'
                    : st === 'min'
                      ? 'bg-accent-soft text-accent-soft-fg border-accent/40 hover:border-accent'
                      : st === 'miss'
                        ? 'bg-surface-2 text-ink-secondary border-border-strong/75 hover:border-border-strong hover:text-ink'
                        : 'bg-bg text-ink-secondary border-dashed border-border hover:border-border-strong hover:text-ink';

                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => {
                      flushPendingDraft(selectedDate);
                      moneyDirtyRef.current = false;
                      setSelectedDate(dateKey);
                    }}
                    aria-pressed={isSelected}
                    aria-label={`${WD_FULL[dow]} ${formatVnShortDate(dateKey)}, ${grab ? 'ngày Grab' : 'ngày tự do'}, ${CELL_STATE_LABEL[st]}`}
                    className={cn(
                      'flex flex-col items-center justify-between gap-1 rounded-lg border px-1 py-2 text-center transition-colors duration-120 cursor-pointer min-w-0 min-h-18 sm:min-h-22',
                      stateClasses,
                      isSelected && 'ring-2 ring-ink ring-offset-2 ring-offset-surface'
                    )}
                  >
                    <span className="text-xs font-medium leading-none">{WD_SHORT[dow]}</span>
                    <span className="font-mono text-sm sm:text-base font-semibold tabular-nums leading-none">
                      {dayNum}
                    </span>
                    <div className="flex flex-col items-center gap-0.5 w-full min-w-0">
                      <span className="hidden sm:inline text-xs font-medium leading-tight truncate max-w-full">
                        {CELL_STATE_LABEL[st]}
                      </span>
                      {grab ? (
                        <span
                          className={cn(
                            'inline-block rounded px-1 py-px text-xs sm:text-xs font-mono font-medium leading-tight',
                            st === 'full'
                              ? 'bg-surface text-ink'
                              : 'bg-surface/90 text-ink-secondary border border-border/60'
                          )}
                        >
                          Grab
                        </span>
                      ) : (
                        <span
                          className="text-xs sm:text-xs leading-tight opacity-0 select-none"
                          aria-hidden="true"
                        >
                          ·
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Weakest-goal callout banner */}
            <div
              role="status"
              className={cn(
                'flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm',
                weekSummary.tipTone === 'success'
                  ? 'bg-status-success-soft text-status-success-fg border-status-success/30'
                  : weekSummary.tipTone === 'warning'
                    ? 'bg-status-warning-soft text-status-warning-fg border-status-warning/30'
                    : 'bg-surface-2 text-ink-secondary border-border'
              )}
            >
              {weekSummary.tipTone === 'success' ? (
                <Check className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <TrendingDown className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <p className="font-medium leading-snug">{weekSummary.tip}</p>
            </div>

            {/* Weekly goal progress bars */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {weekSummary.groups.map(([groupName, metrics]) => (
                <div
                  key={groupName}
                  className="min-w-0 space-y-3 rounded-[var(--radius-md)] border border-border bg-bg/60 p-3.5"
                >
                  <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-ink-muted">
                    {groupName}
                  </h3>
                  <div className="space-y-3">
                    {metrics.map((m) => {
                      const hasTarget = m.t > 0;
                      const pct = hasTarget ? Math.min(100, (m.v / m.t) * 100) : 0;
                      const achieved = hasTarget && m.v >= m.t;

                      return (
                        <div key={m.l} className="space-y-1.5 min-w-0">
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <div className="min-w-0">
                              <span className="font-medium text-ink">{m.l}</span>
                              {m.s && <span className="block text-xs text-ink-muted">{m.s}</span>}
                            </div>
                            <span
                              className={cn(
                                'font-mono text-xs tabular-nums shrink-0 font-medium',
                                achieved ? 'text-status-success-fg' : 'text-ink'
                              )}
                            >
                              {hasTarget
                                ? `${formatNumberVi(m.v)} / ${m.t}${m.u}`
                                : `${formatNumberVi(m.v)}${m.u}`}
                            </span>
                          </div>

                          {hasTarget ? (
                            <div
                              className="h-2 w-full rounded-full bg-surface-2 overflow-hidden"
                              role="progressbar"
                              aria-label={m.l}
                              aria-valuenow={Math.round(pct)}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            >
                              <div
                                className={cn(
                                  'h-full rounded-full',
                                  achieved ? 'bg-status-success' : 'bg-accent'
                                )}
                                style={{ width: `${pct.toFixed(1)}%` }}
                              />
                            </div>
                          ) : (
                            <div className="h-2 w-full rounded-full border border-dashed border-border bg-surface-2/40" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <Separator />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm text-ink">
                <Wallet className="size-4 text-accent shrink-0" aria-hidden="true" />
                <span className="font-medium">Tiết kiệm tuần {selectedWeek}</span>
              </div>
              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-base font-semibold text-ink">
                  {formatMoneyShort(weekSummary.savedVnd)}
                </span>
                {weekSummary.savedVnd > 0 && (
                  <span className="text-xs text-ink-muted">
                    ({Math.round(weekSummary.savedVnd).toLocaleString('vi-VN')} đ)
                  </span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
