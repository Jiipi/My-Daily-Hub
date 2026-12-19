import React, { startTransition, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  CalendarClock,
  Check,
  Clock,
  Lightbulb,
  ListChecks,
  Play,
  Plus,
  Repeat,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { useCalendarRange } from '@/features/calendar/queries';
import { useFocusSessions, useProjects, useUpdateTask } from '@/features/tasks/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn, getVnDateParts } from '../../../shared/date-vn';
import { addMinutesVnDateTime, minutesToHHmm, parseLocalTimeMinutes } from '../../../shared/event-layout';
import { formatTaskPriorityLabel } from '../../../shared/nl-parse';
import type {
  PlannerTask,
  TaskPriority,
  TaskRecurrenceRule,
  TaskSubtask,
  UnifiedCalendarItem
} from '../../../shared/types';

export function findFreeSlotsOnDate(
  dateVn: string,
  items: UnifiedCalendarItem[],
  durationMin = 60,
  limit = 3
): Array<{ startHHmm: string; endHHmm: string; startAt: string; endAt: string }> {
  const vnNow = getVnDateParts();
  const isToday = dateVn === vnNow.dateVn;
  const nowMin = vnNow.hour * 60 + vnNow.minute;
  const minStart = isToday
    ? Math.max(8 * 60 + 30, Math.ceil(nowMin / 15) * 15)
    : 8 * 60 + 30;
  const maxEnd = 22 * 60;

  const busy: Array<[number, number]> = [];
  for (const it of items) {
    if (it.allDay) continue;
    const sDate = it.startAt.slice(0, 10);
    const eDate = it.endAt.slice(0, 10);
    if (eDate < dateVn || sDate > dateVn) continue;
    const sMin = sDate < dateVn ? 0 : parseLocalTimeMinutes(it.startAt);
    const eMin = eDate > dateVn ? 24 * 60 : parseLocalTimeMinutes(it.endAt);
    if (eMin > sMin) busy.push([sMin, eMin]);
  }

  const results: Array<{ startHHmm: string; endHHmm: string; startAt: string; endAt: string }> = [];
  let cursor = minStart;
  while (cursor + durationMin <= maxEnd && results.length < limit) {
    const slotEnd = cursor + durationMin;
    const conflict = busy.find(([bStart, bEnd]) => cursor < bEnd && slotEnd > bStart);
    if (!conflict) {
      const startHHmm = minutesToHHmm(cursor);
      const startAt = `${dateVn}T${startHHmm}`;
      const endAt = addMinutesVnDateTime(startAt, durationMin);
      results.push({
        startHHmm,
        endHHmm: endAt.slice(11, 16),
        startAt,
        endAt
      });
      cursor = slotEnd + 30;
    } else {
      cursor = Math.max(cursor + 15, Math.ceil(conflict[1] / 15) * 15);
    }
  }
  return results;
}

interface TaskInspectorSheetProps {
  task: PlannerTask | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequestDelete?: (task: PlannerTask) => void;
}

export function TaskInspectorSheet({
  task,
  open,
  onOpenChange,
  onRequestDelete
}: TaskInspectorSheetProps) {
  const navigate = useNavigate();
  const todayVn = useTodayVn();
  const { startFocus } = useFocusTimer();
  const updateTask = useUpdateTask();
  const projectsQuery = useProjects();
  const focusQuery = useFocusSessions({ enabled: open });

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDateVn, setDueDateVn] = useState('');
  const [priority, setPriority] = useState<TaskPriority>(0);
  const [projectId, setProjectId] = useState('');
  const [recurrence, setRecurrence] = useState<TaskRecurrenceRule | ''>('');
  const [subtasks, setSubtasks] = useState<TaskSubtask[]>([]);
  const [newSubtask, setNewSubtask] = useState('');

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotes(task.notes ?? '');
    setDueDateVn(task.dueDateVn ?? '');
    setPriority(task.priority);
    setProjectId(task.projectId ?? '');
    setRecurrence(task.recurrenceRule ?? '');
    setSubtasks(task.subtasks ?? []);
    setNewSubtask('');
  }, [task]);

  const slotDateVn = dueDateVn || todayVn;
  const calendarQuery = useCalendarRange(slotDateVn, slotDateVn);

  const freeSlots = useMemo(
    () => findFreeSlotsOnDate(slotDateVn, calendarQuery.data?.items ?? [], 60, 3),
    [slotDateVn, calendarQuery.data?.items]
  );

  if (!task) return null;

  const isDone = task.status === 'done';
  const taskFocusMin = focusQuery.data?.minutesByTaskId[task.id] ?? 0;
  const subtasksDone = subtasks.filter((s) => s.done).length;
  const subtasksPct =
    subtasks.length > 0 ? Math.round((subtasksDone / subtasks.length) * 100) : 0;

  const commitPatch = (patch: Parameters<typeof updateTask.mutate>[0]['payload'], msg?: string) => {
    updateTask.mutate(
      { id: task.id, payload: patch },
      {
        onSuccess: () => {
          if (msg) toast.success(msg);
        }
      }
    );
  };

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast.error('Tiêu đề công việc không được để trống.');
      return;
    }
    commitPatch(
      {
        title: cleanTitle,
        notes: notes.trim(),
        dueDateVn: dueDateVn || null,
        priority,
        projectId: projectId || null,
        recurrenceRule: recurrence || null,
        subtasks
      },
      'Đã lưu chi tiết công việc'
    );
  };

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSubtask.trim();
    if (!clean) return;
    const next: TaskSubtask[] = [
      ...subtasks,
      { id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, title: clean, done: false }
    ];
    setSubtasks(next);
    setNewSubtask('');
    commitPatch({ subtasks: next });
  };

  const handleToggleSubtask = (subId: string) => {
    const next = subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
    setSubtasks(next);
    commitPatch({ subtasks: next });
  };

  const handleRemoveSubtask = (subId: string) => {
    const next = subtasks.filter((s) => s.id !== subId);
    setSubtasks(next);
    commitPatch({ subtasks: next });
  };

  const projects = projectsQuery.data?.projects ?? [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={cn(
          'flex flex-col overflow-y-auto bg-surface',
          isMobile ? 'rounded-t-2xl max-h-[90dvh] pb-8' : 'w-full sm:max-w-lg'
        )}
      >
        {isMobile && (
          <div className="flex justify-center pt-2 pb-1 shrink-0" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-border-strong" />
          </div>
        )}

        <SheetHeader className="border-b border-border pb-3">
          <div className="flex items-center justify-between gap-2 pr-8">
            <SheetTitle className="font-display text-lg font-normal text-ink">
              Chi tiết công việc
            </SheetTitle>
            {taskFocusMin > 0 && (
              <Badge
                variant="outline"
                className="font-mono text-xs tabular-nums bg-accent-soft text-accent-soft-fg border-accent/30"
              >
                <Clock className="size-3 mr-1" aria-hidden="true" />
                {taskFocusMin} phút tập trung
              </Badge>
            )}
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {/* Quick Action Strip: Done, Zen Focus, Content Bridge */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={isDone ? 'outline' : 'secondary'}
              onClick={() =>
                commitPatch(
                  { status: isDone ? 'todo' : 'done' },
                  isDone ? 'Đã mở lại công việc' : 'Đã đánh dấu hoàn thành'
                )
              }
            >
              <Check className="size-3.5" aria-hidden="true" />
              <span>{isDone ? 'Mở lại việc' : 'Đánh dấu xong'}</span>
            </Button>

            {!isDone && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  startFocus({ label: title.trim() || task.title, minutes: 25, targetId: task.id, openZen: true });
                }}
              >
                <Play className="size-3.5" aria-hidden="true" />
                <span>Zen Focus 25p</span>
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
                startTransition(() =>
                  navigate(
                    `/content?sourceText=${encodeURIComponent(
                      `Góc nhìn thực tế từ việc: ${title.trim() || task.title}${notes.trim() ? ` — ${notes.trim().slice(0, 140)}` : ''}`
                    )}`
                  )
                );
              }}
            >
              <Lightbulb className="size-3.5 text-accent" aria-hidden="true" />
              <span>Dàn ý video</span>
            </Button>
          </div>

          {/* Core Editable Meta Form */}
          <form onSubmit={handleSaveMeta} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="inspector-task-title">Tiêu đề</Label>
              <Input
                id="inspector-task-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="font-medium"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inspector-task-notes">Ghi chú &amp; liên kết</Label>
              <Textarea
                id="inspector-task-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi bối cảnh, link tài liệu hoặc tiêu chí hoàn thành…"
              />
            </div>

            {/* Priority Chips */}
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-ink-secondary block">Mức ưu tiên</span>
              <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Chọn mức ưu tiên">
                {([0, 1, 2, 3] as TaskPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={priority === p}
                    onClick={() => setPriority(p)}
                    className={cn(
                      'min-h-9 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                      priority === p
                        ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                        : 'border-border bg-bg text-ink-secondary hover:bg-surface-2'
                    )}
                  >
                    {formatTaskPriorityLabel(p)}
                  </button>
                ))}
              </div>
            </div>

            {/* Due Date Quick Pills + Picker */}
            <div className="space-y-1.5">
              <Label htmlFor="inspector-task-due">Ngày thực hiện</Label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    [todayVn, 'Hôm nay'],
                    [addDaysVn(todayVn, 1), 'Ngày mai'],
                    [addDaysVn(todayVn, 7), 'Tuần sau'],
                    ['', 'Hộp thư']
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={lbl}
                    type="button"
                    aria-pressed={dueDateVn === val}
                    onClick={() => setDueDateVn(val)}
                    className={cn(
                      'min-h-9 sm:min-h-8 px-2.5 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                      dueDateVn === val
                        ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                        : 'border-border bg-bg text-ink-secondary hover:bg-surface-2'
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <Input
                id="inspector-task-due"
                type="date"
                value={dueDateVn}
                onChange={(e) => setDueDateVn(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inspector-task-proj">Dự án (WIP ≤ 3)</Label>
                <Select
                  id="inspector-task-proj"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  <option value="">Không gắn dự án</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inspector-task-rec">Lặp lại</Label>
                <Select
                  id="inspector-task-rec"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as TaskRecurrenceRule | '')}
                >
                  <option value="">Không lặp</option>
                  <option value="daily">Hằng ngày</option>
                  <option value="weekdays">Thứ 2 – Thứ 6</option>
                  <option value="weekly">Hằng tuần</option>
                  <option value="monthly">Hằng tháng</option>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {onRequestDelete ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-status-danger-fg hover:bg-status-danger-soft"
                  onClick={() => {
                    onOpenChange(false);
                    onRequestDelete(task);
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>Xoá việc</span>
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" size="sm" disabled={updateTask.isPending}>
                {updateTask.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </div>
          </form>

          {/* Smart Free-Slot Scheduler */}
          <div className="rounded-lg border border-border bg-surface-2/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                <CalendarClock className="size-3.5 text-accent" aria-hidden="true" />
                <span>Xếp nhanh vào khung trống ({formatDdMmVn(slotDateVn)})</span>
              </span>
              {task.scheduledStart && task.scheduledEnd && (
                <button
                  type="button"
                  onClick={() =>
                    commitPatch(
                      { scheduledStart: null, scheduledEnd: null },
                      'Đã gỡ khỏi khung giờ lịch'
                    )
                  }
                  className="text-xs text-status-danger-fg hover:underline cursor-pointer"
                >
                  Gỡ lịch
                </button>
              )}
            </div>

            {task.scheduledStart && task.scheduledEnd && (
              <p className="text-xs font-mono tabular-nums text-accent font-medium">
                Đang xếp: {formatDdMmVn(task.scheduledStart.slice(0, 10))}{' '}
                {task.scheduledStart.slice(11, 16)}–{task.scheduledEnd.slice(11, 16)}
              </p>
            )}

            {freeSlots.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {freeSlots.map((slot) => (
                  <button
                    key={slot.startAt}
                    type="button"
                    onClick={() =>
                      commitPatch(
                        {
                          dueDateVn: slotDateVn,
                          scheduledStart: slot.startAt,
                          scheduledEnd: slot.endAt
                        },
                        `Đã xếp vào ${slot.startHHmm}–${slot.endHHmm}`
                      )
                    }
                    className="min-h-9 sm:min-h-8 px-2.5 rounded-md border border-border bg-surface hover:border-accent hover:text-accent font-mono text-xs tabular-nums text-ink cursor-pointer transition-colors"
                  >
                    + {slot.startHHmm}–{slot.endHHmm}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Ngày này đã kín khung giờ 08:30–22:00.</p>
            )}
          </div>

          {/* Interactive Subtasks Checklist Studio */}
          <div className="rounded-lg border border-border bg-surface p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                <ListChecks className="size-3.5 text-accent" aria-hidden="true" />
                <span>Các bước con</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                {subtasksDone}/{subtasks.length} ({subtasksPct}%)
              </span>
            </div>

            {subtasks.length > 0 && (
              <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-240"
                  style={{ width: `${subtasksPct}%` }}
                />
              </div>
            )}

            {subtasks.length > 0 && (
              <div className="divide-y divide-border/65">
                {subtasks.map((st) => (
                  <div key={st.id} className="py-2 flex items-center gap-2.5">
                    <Checkbox
                      aria-label={`Bước con: ${st.title}`}
                      checked={st.done}
                      onCheckedChange={() => handleToggleSubtask(st.id)}
                    />
                    <span
                      className={cn(
                        'flex-1 min-w-0 text-sm break-words',
                        st.done ? 'line-through text-ink-muted' : 'text-ink'
                      )}
                    >
                      {st.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSubtask(st.id)}
                      aria-label={`Xoá bước con ${st.title}`}
                      className="size-8 sm:size-6 rounded inline-flex items-center justify-center text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft cursor-pointer"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddSubtask} className="flex items-center gap-2">
              <Input
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                aria-label="Thêm bước con mới"
                placeholder="Gõ bước con rồi nhấn Enter…"
                className="h-9 text-sm"
              />
              <Button type="submit" size="sm" variant="outline" disabled={!newSubtask.trim()}>
                <Plus className="size-4" aria-hidden="true" />
                <span>Thêm</span>
              </Button>
            </form>

            {recurrence && (
              <p className="text-xs text-ink-muted inline-flex items-center gap-1">
                <Repeat className="size-3" aria-hidden="true" />
                <span>Khi tick xong, hệ thống tự tạo kỳ lặp tiếp theo.</span>
              </p>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
