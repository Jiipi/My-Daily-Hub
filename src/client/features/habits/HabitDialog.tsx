import { useEffect, useRef, useState } from 'react';
import { Archive, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/cn';
import type { EventColor, Habit } from '../../../shared/types';
import { HABIT_COLORS } from './colors';
import { useCreateHabit, useDeleteHabit, useUpdateHabit } from './queries';

interface HabitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  habit: Habit | null;
}

const TARGET_OPTIONS = [1, 2, 3, 4, 5, 6, 7] as const;

export function HabitDialog({ open, onOpenChange, habit }: HabitDialogProps) {
  const isEdit = Boolean(habit);
  const createHabit = useCreateHabit();
  const updateHabit = useUpdateHabit();
  const deleteHabit = useDeleteHabit();

  const [name, setName] = useState('');
  const [color, setColor] = useState<EventColor>('cobalt');
  const [targetPerWeek, setTargetPerWeek] = useState<number>(5);
  const [dailyTarget, setDailyTarget] = useState<number>(1);
  const [unitLabel, setUnitLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [archiveArmed, setArchiveArmed] = useState(false);
  const armTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setName(habit?.name ?? '');
      setColor(habit?.color ?? 'cobalt');
      setTargetPerWeek(habit?.targetPerWeek ?? 5);
      setDailyTarget(Math.max(1, Math.min(100, habit?.dailyTarget ?? 1)));
      setUnitLabel(habit?.unitLabel ?? '');
      setErrorMsg('');
      setArchiveArmed(false);
    }
    return () => {
      if (armTimerRef.current !== null) {
        window.clearTimeout(armTimerRef.current);
        armTimerRef.current = null;
      }
    };
  }, [open, habit]);

  const isBusy = createHabit.isPending || updateHabit.isPending || deleteHabit.isPending;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg('Nhập tên thói quen để tiếp tục.');
      return;
    }

    const clampedDaily = Math.max(1, Math.min(100, Math.round(Number(dailyTarget) || 1)));
    const trimmedUnit = clampedDaily > 1 ? unitLabel.trim().slice(0, 24) || null : null;

    if (habit) {
      updateHabit.mutate(
        {
          id: habit.id,
          payload: {
            name: trimmed.slice(0, 120),
            color,
            targetPerWeek,
            dailyTarget: clampedDaily,
            unitLabel: trimmedUnit
          }
        },
        {
          onSuccess: () => onOpenChange(false)
        }
      );
    } else {
      createHabit.mutate(
        {
          name: trimmed.slice(0, 120),
          color,
          targetPerWeek,
          dailyTarget: clampedDaily,
          unitLabel: trimmedUnit
        },
        {
          onSuccess: () => onOpenChange(false)
        }
      );
    }
  };

  const handleArchiveClick = () => {
    if (!habit) return;
    if (!archiveArmed) {
      setArchiveArmed(true);
      if (armTimerRef.current !== null) {
        window.clearTimeout(armTimerRef.current);
      }
      armTimerRef.current = window.setTimeout(() => {
        setArchiveArmed(false);
        armTimerRef.current = null;
      }, 3000);
      return;
    }

    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current);
      armTimerRef.current = null;
    }
    setArchiveArmed(false);
    deleteHabit.mutate(
      { id: habit.id, hard: false },
      {
        onSuccess: () => onOpenChange(false)
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
        <DialogHeader>
          <DialogTitle className="font-display text-lg font-normal text-ink">
            {isEdit ? 'Chỉnh sửa thói quen' : 'Tạo thói quen mới'}
          </DialogTitle>
          <DialogDescription className="text-ink-secondary">
            {isEdit
              ? 'Cập nhật tên, màu nhận diện hoặc số ngày mục tiêu mỗi tuần.'
              : 'Chọn một thói quen nhỏ, rõ ràng để duy trì đều đặn mỗi tuần.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="habit-name-input" className="text-ink">
              Tên thói quen
            </Label>
            <Input
              id="habit-name-input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              maxLength={120}
              placeholder="Ví dụ: Đọc sách 20 phút, Uống đủ 2L nước"
              autoComplete="off"
              autoFocus
              aria-invalid={Boolean(errorMsg)}
              className="bg-bg border-border text-ink"
            />
            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-status-danger-fg">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <span id="habit-color-label" className="block text-sm font-medium text-ink">
              Màu nhận diện
            </span>
            <div
              role="group"
              aria-labelledby="habit-color-label"
              className="grid grid-cols-3 gap-2"
            >
              {HABIT_COLORS.map((c) => {
                const active = color === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setColor(c.key)}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors duration-120 min-h-10 cursor-pointer',
                      active
                        ? cn(c.bgClass, c.fgClass, c.borderClass)
                        : 'border-border bg-bg text-ink-secondary hover:bg-surface-2 hover:text-ink'
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: c.dotVar }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{c.label}</span>
                    </span>
                    {active && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span id="habit-target-label" className="text-sm font-medium text-ink">
                Mục tiêu mỗi tuần
              </span>
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                {targetPerWeek} ngày / tuần
              </span>
            </div>
            <div
              role="group"
              aria-labelledby="habit-target-label"
              className="grid grid-cols-7 gap-1.5"
            >
              {TARGET_OPTIONS.map((num) => {
                const active = targetPerWeek === num;
                return (
                  <button
                    key={num}
                    type="button"
                    aria-pressed={active}
                    aria-label={`${num} ngày mỗi tuần`}
                    onClick={() => setTargetPerWeek(num)}
                    className={cn(
                      'flex items-center justify-center rounded-lg border font-mono text-sm tabular-nums font-medium min-h-10 transition-colors duration-120 cursor-pointer',
                      active
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-border bg-bg text-ink hover:bg-surface-2'
                    )}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="habit-daily-target" className="text-ink text-xs">
                Mục tiêu mỗi ngày
              </Label>
              <Input
                id="habit-daily-target"
                type="number"
                min={1}
                max={100}
                value={dailyTarget}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(100, Number(e.target.value) || 1));
                  setDailyTarget(val);
                }}
                className="bg-bg border-border text-ink font-mono tabular-nums"
              />
              <p className="text-xs text-ink-muted">1 = tick 1 chạm · &gt;1 = bộ đếm</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="habit-unit-label" className="text-ink text-xs">
                Đơn vị (tuỳ chọn)
              </Label>
              <Input
                id="habit-unit-label"
                value={unitLabel}
                disabled={dailyTarget <= 1}
                maxLength={24}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="VD: cốc, trang, phút"
                className="bg-bg border-border text-ink"
              />
            </div>
          </div>

          <DialogFooter className="sm:justify-between gap-2 bg-surface-2/60 border-border">
            {isEdit ? (
              <Button
                type="button"
                variant="outline"
                onClick={handleArchiveClick}
                disabled={isBusy}
                className={cn(
                  'min-h-10 sm:min-h-9 bg-surface',
                  archiveArmed
                    ? 'border-status-warning text-status-warning-fg bg-status-warning-soft/50 hover:bg-status-warning-soft'
                    : 'text-ink-secondary hover:text-ink'
                )}
              >
                <Archive className="size-4" aria-hidden="true" />
                <span>{archiveArmed ? 'Xác nhận lưu trữ?' : 'Lưu trữ'}</span>
              </Button>
            ) : (
              <span className="hidden sm:block" aria-hidden="true" />
            )}

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isBusy}
                className="min-h-10 sm:min-h-9"
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={isBusy} className="min-h-10 sm:min-h-9">
                {isEdit ? 'Lưu thay đổi' : 'Tạo thói quen'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
