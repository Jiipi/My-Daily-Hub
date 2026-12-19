import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import NumberFlow from '@number-flow/react';
import {
  CheckCircle2,
  Flame,
  PiggyBank,
  Shirt,
  Sparkles,
  Star,
  Timer
} from 'lucide-react';
import { toast } from 'sonner';
import { useHabitLogs, useHabits } from '@/features/habits/queries';
import { useFocusSessions, useTasks } from '@/features/tasks/queries';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn, getVnDateParts, isoToDateVn } from '../../../shared/date-vn';

interface WeeklyPulseSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function WeeklyPulseSheet({ open, onOpenChange }: WeeklyPulseSheetProps) {
  const queryClient = useQueryClient();
  const todayVn = useTodayVn();
  const weekFrom = addDaysVn(todayVn, -6);
  const { isoWeekVn } = getVnDateParts();

  const tasksQuery = useTasks();
  const habitsQuery = useHabits(false);
  const habitLogsQuery = useHabitLogs(weekFrom, todayVn);
  const focusQuery = useFocusSessions({ from: weekFrom, to: todayVn, enabled: open });
  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today', todayVn],
    queryFn: () => api.getTodayBriefing(),
    enabled: open
  });

  const existingReview = briefingQuery.data?.weeklyReview ?? null;
  const [workedWell, setWorkedWell] = useState('');
  const [blockedBy, setBlockedBy] = useState('');
  const [changeOneThing, setChangeOneThing] = useState('');
  const [energyLevel, setEnergyLevel] = useState<1 | 2 | 3 | 4 | 5>(4);

  useEffect(() => {
    if (!open || !existingReview) return;
    setWorkedWell(existingReview.workedWell);
    setBlockedBy(existingReview.blockedBy);
    setChangeOneThing(existingReview.changeOneThing);
    const clampedEnergy = Math.min(
      5,
      Math.max(1, Math.round(existingReview.energyLevel || 4))
    ) as 1 | 2 | 3 | 4 | 5;
    setEnergyLevel(clampedEnergy);
  }, [open, existingReview]);

  const saveReviewMutation = useMutation({
    mutationFn: api.saveWeeklyReview,
    onSuccess: () => {
      toast.success(`Đã lưu tổng kết tuần ${isoWeekVn}`);
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      onOpenChange(false);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu tổng kết tuần.');
    }
  });

  const stats = useMemo(() => {
    const tasks = tasksQuery.data?.tasks ?? [];
    const doneInWeek = tasks.filter((t) => {
      if (t.status !== 'done') return false;
      const doneDate = t.completedAt ? isoToDateVn(t.completedAt) : t.dueDateVn ?? '';
      return doneDate >= weekFrom && doneDate <= todayVn;
    }).length;

    const activeHabits = habitsQuery.habits.filter((h) => !h.archivedAt);
    const totalHabitTarget = activeHabits.reduce((sum, h) => sum + h.targetPerWeek, 0);
    const habitDoneMap = new Map<string, number>();
    for (const log of habitLogsQuery.logs) {
      if (log.value > 0) habitDoneMap.set(`${log.habitId}:${log.dateVn}`, log.value);
    }
    let totalHabitHits = 0;
    for (const h of activeHabits) {
      const needed = Math.max(1, h.dailyTarget ?? 1);
      for (let i = 0; i < 7; i++) {
        const d = addDaysVn(weekFrom, i);
        if ((habitDoneMap.get(`${h.id}:${d}`) ?? 0) >= needed) {
          totalHabitHits++;
        }
      }
    }
    const habitRatePct =
      totalHabitTarget > 0 ? Math.min(100, Math.round((totalHabitHits / totalHabitTarget) * 100)) : 0;

    return {
      doneInWeek,
      weekFocusMin: focusQuery.data?.weekMinutes ?? 0,
      habitRatePct,
      streakDays: habitsQuery.activityStreakDays,
      savedVnd: briefingQuery.data?.phase2Stats.totalSavedVnd ?? 0,
      wornTodayCount: briefingQuery.data?.wardrobeStats.wornTodayCount ?? 0,
      cleanClosetCount: briefingQuery.data?.wardrobeStats.cleanCount ?? 0
    };
  }, [
    tasksQuery.data?.tasks,
    habitsQuery.habits,
    habitsQuery.activityStreakDays,
    habitLogsQuery.logs,
    focusQuery.data?.weekMinutes,
    briefingQuery.data,
    weekFrom,
    todayVn
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workedWell.trim() || !blockedBy.trim() || !changeOneThing.trim()) {
      toast.error('Điền ngắn gọn cả 3 ô nhìn lại tuần (mỗi ô 1 câu).');
      return;
    }
    saveReviewMutation.mutate({
      workedWell: workedWell.trim(),
      blockedBy: blockedBy.trim(),
      changeOneThing: changeOneThing.trim(),
      energyLevel
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl overflow-y-auto bg-bg flex flex-col"
      >
        <SheetHeader className="border-b border-border pb-3">
          <div className="space-y-0.5 pr-8">
            <SheetTitle className="font-display text-2xl font-normal text-ink">
              Nhịp Tuần {isoWeekVn}
            </SheetTitle>
            <p className="text-xs font-mono tabular-nums text-ink-muted">
              {formatDdMmVn(weekFrom)} – {formatDdMmVn(todayVn)} · Tổng kết 7 ngày &amp; Rà soát 60 giây
            </p>
          </div>
        </SheetHeader>

        <div className="p-4 space-y-5">
          {/* Editorial Wrapped Summary Grid */}
          <div className="grid grid-cols-2 gap-3">
            <Card variant="editorial" className="py-0">
              <CardContent className="p-3.5 space-y-1">
                <span className="text-xs text-ink-muted inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5 text-status-success" aria-hidden="true" />
                  <span>Việc hoàn thành</span>
                </span>
                <p className="font-display text-3xl font-normal tabular-nums text-ink">
                  <NumberFlow value={stats.doneInWeek} locales="vi-VN" />
                </p>
                <span className="text-xs text-ink-secondary">trong 7 ngày qua</span>
              </CardContent>
            </Card>

            <Card variant="editorial" className="py-0">
              <CardContent className="p-3.5 space-y-1">
                <span className="text-xs text-ink-muted inline-flex items-center gap-1.5">
                  <Timer className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Tập trung sâu</span>
                </span>
                <p className="font-display text-3xl font-normal tabular-nums text-ink">
                  <NumberFlow value={stats.weekFocusMin} locales="vi-VN" suffix="p" />
                </p>
                <span className="text-xs text-ink-secondary">
                  ~{(stats.weekFocusMin / 60).toFixed(1)} giờ Deep Work
                </span>
              </CardContent>
            </Card>

            <Card variant="editorial" className="py-0">
              <CardContent className="p-3.5 space-y-1">
                <span className="text-xs text-ink-muted inline-flex items-center gap-1.5">
                  <Flame className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Giữ nhịp thói quen</span>
                </span>
                <p className="font-display text-3xl font-normal tabular-nums text-ink">
                  <NumberFlow value={stats.habitRatePct} suffix="%" />
                </p>
                <span className="text-xs text-ink-secondary">
                  Chuỗi {stats.streakDays} ngày liên tiếp
                </span>
              </CardContent>
            </Card>

            <Card variant="editorial" className="py-0">
              <CardContent className="p-3.5 space-y-1">
                <span className="text-xs text-ink-muted inline-flex items-center gap-1.5">
                  <PiggyBank className="size-3.5 text-status-success" aria-hidden="true" />
                  <span>Tiền đã giữ ví</span>
                </span>
                <p className="font-display text-2xl sm:text-3xl font-normal tabular-nums text-ink truncate">
                  <NumberFlow value={stats.savedVnd} locales="vi-VN" suffix="₫" />
                </p>
                <span className="text-xs text-ink-secondary inline-flex items-center gap-1">
                  <Shirt className="size-3" aria-hidden="true" />
                  <span>Tủ đồ sẵn sàng: {stats.cleanClosetCount} món</span>
                </span>
              </CardContent>
            </Card>
          </div>

          {/* 3-Question 60-Second Weekly Review Form */}
          <Card className="py-0">
            <CardContent className="p-4 space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-accent shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-semibold text-ink">Rà soát tuần trong 60 giây</h3>
                  <p className="text-xs text-ink-muted">
                    Ghi đúng 3 câu ngắn để điều chỉnh ngữ cảnh năng lượng cho tuần mới.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="wp-worked-well">1. Điều gì hiệu quả nhất tuần này?</Label>
                  <Textarea
                    id="wp-worked-well"
                    rows={2}
                    value={workedWell}
                    onChange={(e) => setWorkedWell(e.target.value)}
                    placeholder="VD: Giữ được khung Deep Work sáng trước 11h30…"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wp-blocked-by">2. Điều gì làm bạn bị kẹt / mất nhịp?</Label>
                  <Textarea
                    id="wp-blocked-by"
                    rows={2}
                    value={blockedBy}
                    onChange={(e) => setBlockedBy(e.target.value)}
                    placeholder="VD: Chiều hay lướt điện thoại kéo dài…"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wp-change-one">3. Tuần sau đổi đúng 1 điều gì?</Label>
                  <Textarea
                    id="wp-change-one"
                    rows={2}
                    value={changeOneThing}
                    onChange={(e) => setChangeOneThing(e.target.value)}
                    placeholder="VD: Bật Zen Focus 25p ngay sau khi mở máy buổi sáng…"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-ink-secondary block">
                    Mức năng lượng trung bình tuần qua
                  </span>
                  <div className="flex items-center gap-1.5" role="group" aria-label="Chọn mức năng lượng từ 1 đến 5">
                    {([1, 2, 3, 4, 5] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        aria-pressed={energyLevel === lvl}
                        aria-label={`Mức năng lượng ${lvl}/5`}
                        onClick={() => setEnergyLevel(lvl)}
                        className={cn(
                          'min-h-10 flex-1 rounded-md border text-xs font-mono font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors',
                          energyLevel === lvl
                            ? 'border-accent bg-accent-soft text-accent-soft-fg'
                            : 'border-border bg-bg text-ink-muted hover:text-ink'
                        )}
                      >
                        <Star
                          className={cn('size-3.5', energyLevel >= lvl && 'fill-current text-accent')}
                          aria-hidden="true"
                        />
                        <span>{lvl}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={saveReviewMutation.isPending}
                  className="w-full min-h-10"
                >
                  {saveReviewMutation.isPending ? 'Đang lưu…' : 'Lưu Tổng Kết Tuần'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </SheetContent>
    </Sheet>
  );
}
