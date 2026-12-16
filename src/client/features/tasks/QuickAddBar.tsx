import React, { useMemo, useState } from 'react';
import { Calendar, CalendarDays, Clock, Flag, Inbox, Plus, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import { formatTaskPriorityLabel, parseVietnameseQuickAdd } from '../../../shared/nl-parse';
import { useCreateTask } from './queries';

interface QuickAddBarProps {
  defaultDueDateVn?: string | null;
  defaultProjectId?: string | null;
  placeholder?: string;
  compact?: boolean;
  inputTestId?: string;
}

type QuickDayChip = 'default' | 'today' | 'tomorrow' | 'inbox';

export function QuickAddBar({
  defaultDueDateVn = null,
  defaultProjectId = null,
  placeholder = 'Thêm nhanh: "mai 9h họp dự án gấp", "thứ 6 14h30 gym", "15/12 nộp CV"...',
  compact = false,
  inputTestId = 'nl-quick-add-input'
}: QuickAddBarProps) {
  const [text, setText] = useState('');
  const [dayChip, setDayChip] = useState<QuickDayChip>('default');
  const [urgentChip, setUrgentChip] = useState(false);
  const createTask = useCreateTask();
  const todayVn = useTodayVn();
  const tomorrowVn = addDaysVn(todayVn, 1);

  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    return parseVietnameseQuickAdd(text, todayVn);
  }, [text, todayVn]);

  const effectiveDueDate = useMemo(() => {
    if (parsed?.dueDateVn) return parsed.dueDateVn;
    if (dayChip === 'today') return todayVn;
    if (dayChip === 'tomorrow') return tomorrowVn;
    if (dayChip === 'inbox') return null;
    return defaultDueDateVn;
  }, [parsed?.dueDateVn, dayChip, todayVn, tomorrowVn, defaultDueDateVn]);

  const effectivePriority = parsed && parsed.priority > 0 ? parsed.priority : urgentChip ? 3 : 0;

  const isTodayActive = effectiveDueDate === todayVn;
  const isTomorrowActive = effectiveDueDate === tomorrowVn;
  const isInboxActive = effectiveDueDate === null;
  const isUrgentActive = effectivePriority === 3;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed || !parsed.title) return;

    const snapshot = parsed;
    const due = effectiveDueDate;
    const priority = effectivePriority;
    createTask.mutate(
      {
        title: snapshot.title,
        dueDateVn: due,
        scheduledStart: snapshot.scheduledStart,
        scheduledEnd: snapshot.scheduledEnd,
        priority,
        projectId: defaultProjectId
      },
      {
        onSuccess: () => {
          toast.success(
            snapshot.scheduledStart
              ? `Đã thêm "${snapshot.title}" (${formatDdMmVn(snapshot.scheduledStart.slice(0, 10))} ${snapshot.scheduledStart.slice(11, 16)})`
              : due
                ? `Đã thêm "${snapshot.title}" (${formatDdMmVn(due)})`
                : `Đã thêm "${snapshot.title}"`
          );
          setText('');
          setDayChip('default');
          setUrgentChip(false);
        }
      }
    );
  };

  if (compact) {
    return (
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          aria-label="Thêm nhanh việc vào dự án"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          className="h-11 sm:h-9 flex-1 min-w-0 rounded-md border border-input bg-surface px-2.5 text-base sm:text-xs text-ink placeholder:text-ink-muted outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          disabled={createTask.isPending || !text.trim()}
          className="h-11 sm:h-9 px-2.5 shrink-0 border border-border"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Thêm</span>
        </Button>
      </form>
    );
  }

  const pillCls = (active: boolean, danger?: boolean) =>
    cn(
      "relative min-h-8 sm:min-h-7 px-2.5 rounded-full border text-[11px] font-medium transition-colors duration-120 cursor-pointer inline-flex items-center gap-1.5 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] sm:before:hidden",
      active
        ? danger
          ? 'border-status-danger/45 bg-status-danger-soft text-status-danger-fg'
          : 'border-accent/45 bg-accent-soft text-accent-soft-fg'
        : 'border-transparent bg-surface-2/80 text-ink-muted hover:text-ink hover:bg-surface-2'
    );

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="rounded-[var(--radius-lg)] border border-border bg-surface shadow-[var(--shadow-card),var(--card-inset-highlight)] transition-colors focus-within:border-accent/65 focus-within:ring-2 focus-within:ring-accent/15 overflow-hidden">
        <div className="flex items-center gap-2 px-3 py-2">
          <input
            aria-label="Thêm nhanh việc bằng ngôn ngữ tự nhiên"
            data-testid={inputTestId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            className="h-11 sm:h-9 flex-1 min-w-0 bg-transparent text-base sm:text-sm text-ink placeholder:text-ink-muted outline-none"
          />
          <Button
            type="submit"
            size="sm"
            disabled={createTask.isPending || !text.trim()}
            className="min-h-11 sm:min-h-9 px-3.5 shrink-0"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Thêm</span>
          </Button>
        </div>

        {/* Preset pills tucked cleanly inside composer footer (visually distinct from view tabs) */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border/75 bg-bg/60 px-3 py-1.5"
          role="group"
          aria-label="Chọn nhanh ngày và ưu tiên"
        >
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2.5 sm:gap-y-1.5">
            <button
              type="button"
              aria-pressed={isTodayActive}
              onClick={() => setDayChip((prev) => (prev === 'today' ? 'default' : 'today'))}
              className={pillCls(isTodayActive)}
            >
              <Sun className="size-3" aria-hidden="true" />
              <span>Hôm nay</span>
            </button>
            <button
              type="button"
              aria-pressed={isTomorrowActive}
              onClick={() => setDayChip((prev) => (prev === 'tomorrow' ? 'default' : 'tomorrow'))}
              className={pillCls(isTomorrowActive)}
            >
              <Calendar className="size-3" aria-hidden="true" />
              <span>Mai</span>
            </button>
            <button
              type="button"
              aria-pressed={isInboxActive}
              onClick={() => setDayChip((prev) => (prev === 'inbox' ? 'default' : 'inbox'))}
              className={pillCls(isInboxActive)}
            >
              <Inbox className="size-3" aria-hidden="true" />
              <span>Hộp thư</span>
            </button>
            <button
              type="button"
              aria-pressed={isUrgentActive}
              onClick={() => setUrgentChip((prev) => !prev)}
              className={pillCls(isUrgentActive, true)}
            >
              <Flag className="size-3" aria-hidden="true" />
              <span>Gấp</span>
            </button>
          </div>
          <span className="hidden sm:inline text-[11px] font-mono text-ink-muted">
            Enter để lưu nhanh
          </span>
        </div>
      </div>

      {parsed && (parsed.dueDateVn || parsed.scheduledStart || parsed.priority > 0) && (
        <div
          data-testid="nl-quick-add-preview"
          className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary px-1"
        >
          <span className="text-ink-muted">Nhận diện:</span>
          <Badge variant="outline" className="font-normal">
            {parsed.title}
          </Badge>
          {parsed.dueDateVn && (
            <Badge variant="secondary" className="font-mono gap-1">
              <CalendarDays className="size-3" aria-hidden="true" />
              {formatDdMmVn(parsed.dueDateVn)}
            </Badge>
          )}
          {parsed.scheduledStart && parsed.scheduledEnd && (
            <Badge variant="secondary" className="font-mono gap-1">
              <Clock className="size-3" aria-hidden="true" />
              {parsed.scheduledStart.slice(11, 16)}–{parsed.scheduledEnd.slice(11, 16)}
            </Badge>
          )}
          {parsed.priority > 0 && (
            <Badge variant="secondary" className="gap-1">
              <Flag className="size-3" aria-hidden="true" />
              {formatTaskPriorityLabel(parsed.priority)}
            </Badge>
          )}
        </div>
      )}
    </form>
  );
}
