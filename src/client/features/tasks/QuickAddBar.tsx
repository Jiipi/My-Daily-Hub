import React, { useMemo, useState } from 'react';
import { CalendarDays, Clock, Flag, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import { formatTaskPriorityLabel, parseVietnameseQuickAdd } from '../../../shared/nl-parse';
import { useCreateTask } from './queries';

interface QuickAddBarProps {
  defaultDueDateVn?: string | null;
  defaultProjectId?: string | null;
  placeholder?: string;
}

type QuickDayChip = 'default' | 'today' | 'tomorrow' | 'inbox';

export function QuickAddBar({
  defaultDueDateVn = null,
  defaultProjectId = null,
  placeholder = 'Thêm nhanh: "mai 9h họp dự án gấp", "thứ 6 14h30 gym", "15/12 nộp CV"...'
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

  const chipCls = (active: boolean) =>
    cn(
      'min-h-8 sm:min-h-7 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-1',
      active
        ? 'border-accent bg-accent-soft text-accent-soft-fg'
        : 'border-border bg-surface text-ink-muted hover:text-ink'
    );

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="flex items-center gap-2">
        <Input
          aria-label="Thêm nhanh việc bằng ngôn ngữ tự nhiên"
          data-testid="nl-quick-add-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          className="h-10 bg-surface"
        />
        <Button type="submit" disabled={createTask.isPending || !text.trim()} className="h-10 px-4">
          <Plus className="size-4" />
          <span>Thêm</span>
        </Button>
      </div>

      {/* Chọn nhanh hạn & ưu tiên 1 chạm cho điện thoại */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chọn nhanh ngày và ưu tiên">
        <button
          type="button"
          aria-pressed={dayChip === 'today' || (dayChip === 'default' && defaultDueDateVn === todayVn)}
          onClick={() => setDayChip((prev) => (prev === 'today' ? 'default' : 'today'))}
          className={chipCls(
            dayChip === 'today' || (dayChip === 'default' && defaultDueDateVn === todayVn && !parsed?.dueDateVn)
          )}
        >
          Hôm nay
        </button>
        <button
          type="button"
          aria-pressed={dayChip === 'tomorrow'}
          onClick={() => setDayChip((prev) => (prev === 'tomorrow' ? 'default' : 'tomorrow'))}
          className={chipCls(dayChip === 'tomorrow')}
        >
          Mai
        </button>
        <button
          type="button"
          aria-pressed={dayChip === 'inbox' || (dayChip === 'default' && defaultDueDateVn === null)}
          onClick={() => setDayChip((prev) => (prev === 'inbox' ? 'default' : 'inbox'))}
          className={chipCls(
            dayChip === 'inbox' || (dayChip === 'default' && defaultDueDateVn === null && !parsed?.dueDateVn)
          )}
        >
          Hộp thư
        </button>
        <button
          type="button"
          aria-pressed={urgentChip}
          onClick={() => setUrgentChip((prev) => !prev)}
          className={chipCls(urgentChip)}
        >
          <Flag className="size-3" aria-hidden="true" />
          <span>Gấp</span>
        </button>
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
              <CalendarDays className="size-3" />
              {formatDdMmVn(parsed.dueDateVn)}
            </Badge>
          )}
          {parsed.scheduledStart && parsed.scheduledEnd && (
            <Badge variant="secondary" className="font-mono gap-1">
              <Clock className="size-3" />
              {parsed.scheduledStart.slice(11, 16)}–{parsed.scheduledEnd.slice(11, 16)}
            </Badge>
          )}
          {parsed.priority > 0 && (
            <Badge variant="secondary" className="gap-1">
              <Flag className="size-3" />
              {formatTaskPriorityLabel(parsed.priority)}
            </Badge>
          )}
        </div>
      )}
    </form>
  );
}
