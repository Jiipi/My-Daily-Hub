import React, { useMemo, useState } from 'react';
import { CalendarDays, Clock, Flag, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useTodayVn } from '@/lib/use-today-vn';
import { formatDdMmVn } from '../../../shared/date-vn';
import { formatTaskPriorityLabel, parseVietnameseQuickAdd } from '../../../shared/nl-parse';
import { useCreateTask } from './queries';

interface QuickAddBarProps {
  defaultDueDateVn?: string | null;
  defaultProjectId?: string | null;
  placeholder?: string;
}

export function QuickAddBar({
  defaultDueDateVn = null,
  defaultProjectId = null,
  placeholder = 'Thêm nhanh: "mai 9h họp dự án gấp", "thứ 6 14h30 gym", "15/12 nộp CV"...'
}: QuickAddBarProps) {
  const [text, setText] = useState('');
  const createTask = useCreateTask();
  const todayVn = useTodayVn();

  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    return parseVietnameseQuickAdd(text, todayVn);
  }, [text, todayVn]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed || !parsed.title) return;

    const snapshot = parsed;
    createTask.mutate(
      {
        title: snapshot.title,
        dueDateVn: snapshot.dueDateVn ?? defaultDueDateVn,
        scheduledStart: snapshot.scheduledStart,
        scheduledEnd: snapshot.scheduledEnd,
        priority: snapshot.priority,
        projectId: defaultProjectId
      },
      {
        onSuccess: () => {
          toast.success(
            snapshot.scheduledStart
              ? `Đã thêm "${snapshot.title}" (${formatDdMmVn(snapshot.scheduledStart.slice(0, 10))} ${snapshot.scheduledStart.slice(11, 16)})`
              : `Đã thêm "${snapshot.title}"`
          );
          setText('');
        }
      }
    );
  };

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
