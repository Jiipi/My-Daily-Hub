import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  FolderKanban,
  GripVertical,
  Inbox,
  ListChecks,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Repeat,
  Search,
  Star,
  Timer,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { api } from '@/lib/api';
import { DragDropProvider, useSortable } from '@/lib/dnd-adapter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import { formatTaskPriorityLabel } from '../../../shared/nl-parse';
import type {
  PlannerTask,
  ProjectDomain,
  TaskPriority,
  TaskRecurrenceRule
} from '../../../shared/types';
import { QuickAddBar } from './QuickAddBar';
import { TaskInspectorSheet } from './TaskInspectorSheet';
import {
  useCreateProject,
  useDeleteMit,
  useDeleteProject,
  useMitsByDate,
  useProjects,
  useReorderTasks,
  useTasks,
  useToggleMit,
  useToggleTaskFocus,
  useUpdateProject,
  useUpdateTask
} from './queries';

const RECURRENCE_LABELS: Record<TaskRecurrenceRule, string> = {
  daily: 'Hằng ngày',
  weekdays: 'T2–T6',
  weekly: 'Hằng tuần',
  monthly: 'Hằng tháng'
};

// Module-level pending delete registry: survives SPA route transitions so Undo stays reliable & cache always syncs
interface PendingTaskDeleteEntry {
  timerId: number;
  commit: () => void;
}
const pendingTaskDeletes = new Map<string, PendingTaskDeleteEntry>();
let pagehideFlushBound = false;

function ensurePagehideTaskDeleteFlush() {
  if (pagehideFlushBound || typeof window === 'undefined') return;
  pagehideFlushBound = true;
  window.addEventListener('pagehide', () => {
    if (pendingTaskDeletes.size === 0) return;
    const entries = Array.from(pendingTaskDeletes.entries());
    pendingTaskDeletes.clear();
    for (const [id, entry] of entries) {
      window.clearTimeout(entry.timerId);
      void fetch(`/api/tasks/${encodeURIComponent(id)}?clearMit=1`, {
        method: 'DELETE',
        credentials: 'same-origin',
        keepalive: true
      }).catch(() => {});
    }
  });
}

type TasksTab = 'today' | 'inbox' | 'upcoming' | 'projects';

const PRIORITY_META: Record<TaskPriority, { label: string; cls: string }> = {
  0: { label: formatTaskPriorityLabel(0), cls: 'text-ink-muted border-border' },
  1: {
    label: formatTaskPriorityLabel(1),
    cls: 'text-ev-cobalt-fg bg-ev-cobalt-bg border-ev-cobalt-border'
  },
  2: {
    label: formatTaskPriorityLabel(2),
    cls: 'text-status-warning-fg bg-status-warning-soft border-status-warning/30'
  },
  3: {
    label: formatTaskPriorityLabel(3),
    cls: 'text-status-danger-fg bg-status-danger-soft border-status-danger/35'
  }
};

function isTaskOverdue(task: PlannerTask, todayVn: string): boolean {
  if (task.status !== 'todo') return false;
  if (task.dueDateVn && task.dueDateVn < todayVn) return true;
  if (!task.dueDateVn && task.scheduledStart && task.scheduledStart.slice(0, 10) < todayVn) {
    return true;
  }
  return false;
}

function getEffectiveTaskDate(task: PlannerTask): string | null {
  return task.dueDateVn ?? (task.scheduledStart ? task.scheduledStart.slice(0, 10) : null);
}

interface TaskRowBaseProps {
  task: PlannerTask;
  projectTitle?: string;
  todayVn: string;
  isFocused?: boolean;
  isFocusingNow?: boolean;
  focusPending?: boolean;
  onToggleDone: (task: PlannerTask) => void;
  onToggleSubtask?: (task: PlannerTask, subtaskId: string) => void;
  onStartFocus?: (task: PlannerTask) => void;
  onToggleFocus?: (task: PlannerTask) => void;
  onEditTask: (task: PlannerTask) => void;
  onQuickSetDueDate?: (task: PlannerTask, targetDateVn: string, label: string) => void;
  onSchedule: (task: PlannerTask, dateVn: string, startHHmm: string, endHHmm: string) => void;
  onUnschedule?: (task: PlannerTask) => void;
  onChangePriority: (task: PlannerTask, priority: TaskPriority) => void;
  onRequestDelete: (task: PlannerTask) => void;
  containerRef?: (el: Element | null) => void;
  handleRef?: (el: Element | null) => void;
  isDragging?: boolean;
  sortable?: boolean;
}

function TaskRowInner({
  task,
  projectTitle,
  todayVn,
  isFocused = false,
  isFocusingNow = false,
  focusPending = false,
  onToggleDone,
  onToggleSubtask,
  onStartFocus,
  onToggleFocus,
  onEditTask,
  onQuickSetDueDate,
  onSchedule,
  onUnschedule,
  onChangePriority,
  onRequestDelete,
  containerRef,
  handleRef,
  isDragging = false,
  sortable = false
}: TaskRowBaseProps) {
  const [schedDate, setSchedDate] = useState(
    task.scheduledStart?.slice(0, 10) || task.dueDateVn || todayVn
  );
  const [schedStart, setSchedStart] = useState(task.scheduledStart?.slice(11, 16) || '09:00');
  const [schedEnd, setSchedEnd] = useState(task.scheduledEnd?.slice(11, 16) || '10:00');
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<'actions' | 'schedule'>('actions');

  useEffect(() => {
    setSchedDate(task.scheduledStart?.slice(0, 10) || task.dueDateVn || todayVn);
    setSchedStart(task.scheduledStart?.slice(11, 16) || '09:00');
    setSchedEnd(task.scheduledEnd?.slice(11, 16) || '10:00');
  }, [task.dueDateVn, task.scheduledStart, task.scheduledEnd, todayVn]);

  const isDone = task.status === 'done';
  const isOverdue = isTaskOverdue(task, todayVn);
  const prio = PRIORITY_META[task.priority];
  const subtasks = task.subtasks ?? [];
  const subtasksDone = subtasks.filter((s) => s.done).length;

  const handleMenuOpenChange = (open: boolean) => {
    setMenuOpen(open);
    if (!open) setMenuView('actions');
  };

  return (
    <div
      ref={containerRef}
      data-testid={`task-row-${task.id}`}
      className={cn(
        'px-3.5 py-2.5 flex items-start gap-2.5 transition-colors duration-150 hover:bg-surface-2/50',
        isFocused && !isDone && 'border-l-2 border-l-accent bg-accent-soft/18 pl-3 hover:bg-accent-soft/28',
        isDragging && 'opacity-50 ring-2 ring-inset ring-accent bg-surface',
        isDone && 'bg-surface-2/25'
      )}
    >
      {sortable && (
        <button
          ref={handleRef}
          type="button"
          aria-label={`Kéo sắp xếp ${task.title}`}
          className="relative text-ink-muted hover:text-ink cursor-grab active:cursor-grabbing shrink-0 touch-none mt-1 before:absolute before:-inset-3 before:content-['']"
        >
          <GripVertical className="size-4" />
        </button>
      )}

      <div className="pt-0.5 shrink-0">
        <Checkbox
          aria-label={`Hoàn thành việc ${task.title}`}
          checked={isDone}
          onCheckedChange={() => onToggleDone(task)}
        />
      </div>

      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={() => onEditTask(task)}
          className="w-full text-left py-0.5 cursor-pointer group"
        >
          <span
            className={cn(
              'text-sm font-medium block line-clamp-2 break-words leading-snug transition-colors group-hover:text-accent',
              isDone ? 'line-through text-ink-muted' : 'text-ink'
            )}
          >
            {task.title}
          </span>
          {task.notes && (
            <span className="block text-xs text-ink-muted line-clamp-1 mt-0.5">{task.notes}</span>
          )}
          {(task.priority > 0 ||
            isOverdue ||
            isFocused ||
            projectTitle ||
            task.dueDateVn ||
            task.scheduledStart ||
            task.recurrenceRule ||
            subtasks.length > 0) && (
            <span className="flex items-center gap-1.5 text-xs text-ink-muted mt-1 flex-wrap">
              {isFocused && (
                <Badge
                  variant="outline"
                  className="text-xs h-5 px-1.5 font-medium border-accent/40 bg-accent-soft/70 text-accent-soft-fg"
                >
                  Trọng tâm
                </Badge>
              )}
              {task.priority > 0 && (
                <Badge
                  variant="outline"
                  className={cn('text-xs h-5 px-1.5 font-medium', prio.cls)}
                >
                  {prio.label}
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
                  <span>{RECURRENCE_LABELS[task.recurrenceRule]}</span>
                </Badge>
              )}
              {subtasks.length > 0 && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-xs text-ink-secondary">
                  <ListChecks className="size-3" aria-hidden="true" />
                  {subtasksDone}/{subtasks.length}
                </span>
              )}
              {projectTitle && (
                <Badge variant="outline" className="text-xs h-5 px-1.5">
                  {projectTitle}
                </Badge>
              )}
              {task.dueDateVn ? (
                <span
                  className={cn('font-mono', isOverdue && 'text-status-danger-fg font-semibold')}
                >
                  {formatDdMmVn(task.dueDateVn)}
                </span>
              ) : task.scheduledStart ? (
                <span className="font-mono">{formatDdMmVn(task.scheduledStart.slice(0, 10))}</span>
              ) : null}
              {task.scheduledStart && task.scheduledEnd && (
                <span className="inline-flex items-center gap-1 font-mono text-accent">
                  <Clock className="size-3" aria-hidden="true" />
                  {task.scheduledStart.slice(11, 16)}–{task.scheduledEnd.slice(11, 16)}
                </span>
              )}
            </span>
          )}
        </button>

        {!isDone && subtasks.length > 0 && onToggleSubtask && (
          <div className="mt-1.5 space-y-1 pl-0.5">
            {subtasks.map((st) => (
              <div key={st.id} className="flex items-center gap-2 text-xs">
                <Checkbox
                  aria-label={`Bước con: ${st.title}`}
                  checked={st.done}
                  onCheckedChange={() => onToggleSubtask(task, st.id)}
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

      {/* Nút 1 chạm: Tập trung (⏱) + Gắn/bỏ Trọng tâm (★) + Hôm nay/Mai */}
      <div className="flex items-center gap-1 shrink-0 pt-0.5">
        {!isDone && onStartFocus && (
          <button
            type="button"
            onClick={() => onStartFocus(task)}
            aria-label={`Tập trung làm: ${task.title}`}
            title="Bắt đầu 25 phút tập trung cho việc này"
            className={cn(
              'min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 -my-1.5 sm:-my-1 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer shrink-0',
              isFocusingNow
                ? 'text-accent bg-accent-soft/85'
                : 'text-ink-muted hover:text-accent hover:bg-surface-2'
            )}
          >
            <Timer className="size-4" aria-hidden="true" />
          </button>
        )}
        {onToggleFocus && (!isDone || isFocused) && (
          <button
            type="button"
            disabled={focusPending}
            onClick={() => onToggleFocus(task)}
            aria-pressed={isFocused}
            aria-label={isFocused ? `Bỏ Trọng tâm: ${task.title}` : `Gắn Trọng tâm: ${task.title}`}
            title={isFocused ? 'Bỏ khỏi Trọng tâm hôm nay' : 'Gắn Trọng tâm hôm nay (tối đa 3)'}
            data-testid={`task-focus-btn-${task.id}`}
            className={cn(
              'min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 -my-1.5 sm:-my-1 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer shrink-0',
              isFocused
                ? 'text-accent bg-accent-soft/75 hover:bg-accent-soft'
                : 'text-ink-muted hover:text-accent hover:bg-surface-2'
            )}
          >
            <Star className={cn('size-4', isFocused && 'fill-current')} aria-hidden="true" />
          </button>
        )}

        {!isDone && onQuickSetDueDate && (
          <>
            {!task.dueDateVn || isOverdue || task.dueDateVn > todayVn ? (
              <button
                type="button"
                onClick={() => onQuickSetDueDate(task, todayVn, 'hôm nay')}
                className="relative min-h-8 px-2.5 rounded-md border border-border bg-bg text-xs font-medium text-ink-secondary before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] sm:before:hidden hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg cursor-pointer transition-colors"
                title="Đưa vào danh sách Hôm nay"
              >
                Hôm nay
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onQuickSetDueDate(task, addDaysVn(todayVn, 1), 'ngày mai')}
                className="relative min-h-8 px-2.5 rounded-md border border-border bg-bg text-xs font-medium text-ink-muted before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] sm:before:hidden hover:text-ink hover:bg-surface-2 cursor-pointer transition-colors"
                title="Dời sang ngày mai"
              >
                Dời mai
              </button>
            )}
          </>
        )}
      </div>

      <Popover open={menuOpen} onOpenChange={handleMenuOpenChange}>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label={`Tuỳ chọn cho việc ${task.title}`}
              title="Tuỳ chọn"
              className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 -mr-1.5 -my-1.5 sm:-my-1 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-2 cursor-pointer shrink-0"
            >
              <MoreHorizontal className="size-4" />
            </button>
          }
        />
        <PopoverContent
          className={menuView === 'schedule' ? 'w-64 space-y-3' : 'w-56 p-2 space-y-2'}
          align="end"
        >
          {menuView === 'actions' ? (
            <>
              <div className="space-y-1.5 px-1">
                <p className="text-xs font-medium text-ink-muted flex items-center gap-1.5">
                  <Flag className="size-3" aria-hidden="true" />
                  <span>Mức ưu tiên</span>
                </p>
                <div
                  className="grid grid-cols-2 gap-1"
                  role="group"
                  aria-label={`Đổi ưu tiên ${task.title}`}
                >
                  {([3, 2, 1, 0] as const).map((level) => {
                    const meta = PRIORITY_META[level];
                    const active = task.priority === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          onChangePriority(task, level);
                          setMenuOpen(false);
                        }}
                        className={cn(
                          'min-h-9 sm:min-h-8 rounded-md border px-2 text-xs font-medium transition-colors cursor-pointer',
                          active
                            ? cn(meta.cls, 'ring-1 ring-ink/30 font-semibold')
                            : 'border-border bg-bg text-ink-secondary hover:bg-surface-2'
                        )}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-border pt-1.5 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onEditTask(task);
                  }}
                  className="w-full min-h-10 sm:min-h-8 px-2 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left"
                >
                  <Pencil className="size-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                  <span>Sửa</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMenuView('schedule')}
                  aria-label={`Xếp lịch cho ${task.title}`}
                  className="w-full min-h-10 sm:min-h-8 px-2 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left"
                >
                  <CalendarPlus className="size-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                  <span>Xếp vào lịch</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestDelete(task);
                  }}
                  aria-label={`Xoá việc ${task.title}`}
                  className="w-full min-h-10 sm:min-h-8 px-2 rounded-md flex items-center gap-2 text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft cursor-pointer text-left"
                >
                  <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Xoá việc</span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setMenuView('actions')}
                  className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  <span>Quay lại</span>
                </button>
                <p className="text-xs font-semibold text-ink">Xếp vào Lịch</p>
              </div>
              <div className="space-y-2.5">
                {/* Chọn nhanh khung giờ 1 chạm */}
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['Sáng 9h', '09:00', '10:00'],
                      ['Chiều 14h', '14:00', '15:00'],
                      ['Tối 19h30', '19:30', '20:30']
                    ] as const
                  ).map(([lbl, st, en]) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => {
                        setSchedStart(st);
                        setSchedEnd(en);
                      }}
                      className={cn(
                        'min-h-8 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                        schedStart === st
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-bg text-ink-secondary hover:text-ink'
                      )}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`sc-d-${task.id}`} className="text-xs">
                    Ngày
                  </Label>
                  <Input
                    id={`sc-d-${task.id}`}
                    type="date"
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="font-mono h-8 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor={`sc-s-${task.id}`} className="text-xs">
                      Từ
                    </Label>
                    <Input
                      id={`sc-s-${task.id}`}
                      type="time"
                      value={schedStart}
                      onChange={(e) => setSchedStart(e.target.value)}
                      className="font-mono h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`sc-e-${task.id}`} className="text-xs">
                      Đến
                    </Label>
                    <Input
                      id={`sc-e-${task.id}`}
                      type="time"
                      value={schedEnd}
                      onChange={(e) => setSchedEnd(e.target.value)}
                      className="font-mono h-8 text-xs"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      onSchedule(task, schedDate, schedStart, schedEnd);
                      handleMenuOpenChange(false);
                    }}
                  >
                    Lưu lịch
                  </Button>
                  {task.scheduledStart && onUnschedule && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onUnschedule(task);
                        handleMenuOpenChange(false);
                      }}
                    >
                      Bỏ khung giờ
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

interface SortableTaskRowProps
  extends Omit<TaskRowBaseProps, 'containerRef' | 'handleRef' | 'isDragging' | 'sortable'> {
  index: number;
}

function SortableTaskRow({ index, ...rest }: SortableTaskRowProps) {
  const { ref, handleRef, isDragging } = useSortable({
    id: rest.task.id,
    index
  });

  return (
    <TaskRowInner
      {...rest}
      containerRef={ref}
      handleRef={handleRef}
      isDragging={isDragging}
      sortable
    />
  );
}

export function TasksPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { session: focusSession, startFocus } = useFocusTimer();
  const todayVn = useTodayVn();
  const tomorrowVn = addDaysVn(todayVn, 1);
  const weekEndVn = addDaysVn(todayVn, 7);

  const [tab, setTab] = useState<TasksTab>(() => {
    const p = searchParams.get('tab');
    return p === 'today' || p === 'inbox' || p === 'upcoming' || p === 'projects' ? p : 'today';
  });
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>(() => {
    const p = searchParams.get('priority');
    if (p === '0' || p === '1' || p === '2' || p === '3') return Number(p) as TaskPriority;
    return 'all';
  });
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') ?? '');
  const [showCompleted, setShowCompleted] = useState(false);

  const lastLocationKeyRef = useRef(location.key);
  useEffect(() => {
    if (location.key === lastLocationKeyRef.current) return;
    lastLocationKeyRef.current = location.key;
    const tabParam = searchParams.get('tab');
    if (
      tabParam === 'today' ||
      tabParam === 'inbox' ||
      tabParam === 'upcoming' ||
      tabParam === 'projects'
    ) {
      setTab(tabParam);
    } else {
      setTab('today');
    }
    const qParam = searchParams.get('q');
    setSearchQuery(qParam ?? '');
    const pParam = searchParams.get('priority');
    if (pParam === '0' || pParam === '1' || pParam === '2' || pParam === '3') {
      setPriorityFilter(Number(pParam) as TaskPriority);
    } else {
      setPriorityFilter('all');
    }
  }, [location.key, searchParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (tab !== 'today') next.set('tab', tab);
          else next.delete('tab');
          if (priorityFilter !== 'all') next.set('priority', String(priorityFilter));
          else next.delete('priority');
          if (searchQuery.trim()) next.set('q', searchQuery.trim());
          else next.delete('q');
          return next.toString() === prev.toString() ? prev : next;
        },
        { replace: true }
      );
    }, 180);
    return () => window.clearTimeout(timer);
  }, [tab, priorityFilter, searchQuery, setSearchParams]);

  // Delayed 5s delete with Undo — survives SPA route changes, only raw keepalive on real tab close
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(
    () => new Set(pendingTaskDeletes.keys())
  );

  // 2-step arm delete for Projects
  const [armedDeleteProjId, setArmedDeleteProjId] = useState<string | null>(null);
  const projDeleteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    ensurePagehideTaskDeleteFlush();
    return () => {
      if (projDeleteTimerRef.current !== null) {
        window.clearTimeout(projDeleteTimerRef.current);
      }
    };
  }, []);

  // Live Slide-over Task Inspector state
  const [inspectingTaskId, setInspectingTaskId] = useState<string | null>(null);

  // New project dialog
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projDomain, setProjDomain] = useState<ProjectDomain>('work');
  const [projNotes, setProjNotes] = useState('');

  const tasksQuery = useTasks();
  const projectsQuery = useProjects();
  const mitsQuery = useMitsByDate(todayVn);

  const mitsToday = useMemo(() => mitsQuery.data?.mits ?? [], [mitsQuery.data?.mits]);

  const updateTask = useUpdateTask();
  const reorderTasks = useReorderTasks();
  const toggleTaskFocus = useToggleTaskFocus(todayVn, mitsToday);
  const toggleMit = useToggleMit();
  const deleteMit = useDeleteMit();
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const deleteProject = useDeleteProject();

  const allTasks = useMemo(
    () => (tasksQuery.data?.tasks ?? []).filter((t) => !pendingDeleteIds.has(t.id)),
    [tasksQuery.data?.tasks, pendingDeleteIds]
  );

  const projects = projectsQuery.data?.projects ?? [];
  const activeProjects = useMemo(
    () => projects.filter((p) => p.status === 'active'),
    [projects]
  );
  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p.title])),
    [projects]
  );

  const todayMitByTaskId = useMemo(() => {
    const map = new Map<string, (typeof mitsToday)[number]>();
    for (const m of mitsToday) {
      if (m.taskId) map.set(m.taskId, m);
    }
    return map;
  }, [mitsToday]);

  const isTaskFocusedToday = (task: PlannerTask): boolean =>
    todayMitByTaskId.has(task.id) || task.mitSlot != null;

  // Live pending counts per tab
  const tabCounts = useMemo(() => {
    let today = 0;
    let inbox = 0;
    let upcoming = 0;
    const activeTaskIds = new Set(allTasks.map((t) => t.id));
    for (const t of allTasks) {
      if (t.status !== 'todo') continue;
      if (!t.dueDateVn && !t.projectId && !t.scheduledStart) {
        inbox++;
      }
      const isTodayMatch =
        t.dueDateVn === todayVn ||
        t.scheduledStart?.startsWith(todayVn) ||
        todayMitByTaskId.has(t.id) ||
        t.mitSlot != null;
      const overdue = isTaskOverdue(t, todayVn);
      if (isTodayMatch || overdue) {
        today++;
      }
      if (
        (t.dueDateVn && t.dueDateVn > todayVn) ||
        (!t.dueDateVn && t.scheduledStart && t.scheduledStart.slice(0, 10) > todayVn)
      ) {
        upcoming++;
      }
    }
    for (const m of mitsToday) {
      if (m.status !== 'done' && (!m.taskId || !activeTaskIds.has(m.taskId))) {
        today++;
      }
    }
    return { today, inbox, upcoming };
  }, [allTasks, todayVn, todayMitByTaskId, mitsToday]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const hasActiveFilter = priorityFilter !== 'all' || normalizedSearch.length > 0;

  const filteredByTab = useMemo(() => {
    const byPrio =
      priorityFilter === 'all'
        ? allTasks
        : allTasks.filter((t) => t.priority === priorityFilter);

    const bySearch = normalizedSearch
      ? byPrio.filter(
          (t) =>
            t.title.toLowerCase().includes(normalizedSearch) ||
            t.notes.toLowerCase().includes(normalizedSearch)
        )
      : byPrio;

    if (tab === 'inbox') {
      return bySearch.filter((t) => !t.dueDateVn && !t.projectId && !t.scheduledStart);
    }
    if (tab === 'today') {
      return bySearch.filter((t) => {
        const isTodayMatch =
          t.dueDateVn === todayVn ||
          t.scheduledStart?.startsWith(todayVn) ||
          todayMitByTaskId.has(t.id) ||
          t.mitSlot != null;
        return isTodayMatch || isTaskOverdue(t, todayVn);
      });
    }
    if (tab === 'upcoming') {
      return bySearch.filter((t) => {
        if (t.dueDateVn && t.dueDateVn > todayVn) return true;
        if (!t.dueDateVn && t.scheduledStart && t.scheduledStart.slice(0, 10) > todayVn) {
          return true;
        }
        return false;
      });
    }
    return bySearch;
  }, [allTasks, priorityFilter, normalizedSearch, tab, todayVn, todayMitByTaskId]);

  const todoTasks = useMemo(
    () => filteredByTab.filter((t) => t.status === 'todo'),
    [filteredByTab]
  );
  const doneTasks = useMemo(
    () => filteredByTab.filter((t) => t.status === 'done'),
    [filteredByTab]
  );

  const focusedTodayTasks = useMemo(
    () =>
      tab === 'today'
        ? todoTasks
            .filter((t) => todayMitByTaskId.has(t.id) || t.mitSlot != null)
            .sort((a, b) => {
              const sa = todayMitByTaskId.get(a.id)?.slot ?? a.mitSlot ?? 99;
              const sb = todayMitByTaskId.get(b.id)?.slot ?? b.mitSlot ?? 99;
              return sa - sb;
            })
        : [],
    [tab, todoTasks, todayMitByTaskId]
  );

  const orphanMitsToday = useMemo(() => {
    if (tab !== 'today' || priorityFilter !== 'all') return [];
    const activeIds = new Set(allTasks.map((t) => t.id));
    return mitsToday.filter((m) => {
      const isOrphan = !m.taskId || !activeIds.has(m.taskId);
      if (!isOrphan) return false;
      if (normalizedSearch && !m.title.toLowerCase().includes(normalizedSearch)) return false;
      return true;
    });
  }, [tab, priorityFilter, allTasks, mitsToday, normalizedSearch]);

  const orphanTodoMits = useMemo(
    () => orphanMitsToday.filter((m) => m.status !== 'done'),
    [orphanMitsToday]
  );
  const orphanDoneMits = useMemo(
    () => orphanMitsToday.filter((m) => m.status === 'done'),
    [orphanMitsToday]
  );

  const overdueTodayTasks = useMemo(
    () =>
      tab === 'today'
        ? todoTasks.filter(
            (t) => !(todayMitByTaskId.has(t.id) || t.mitSlot != null) && isTaskOverdue(t, todayVn)
          )
        : [],
    [tab, todoTasks, todayVn, todayMitByTaskId]
  );
  const currentTodayTasks = useMemo(
    () =>
      tab === 'today'
        ? todoTasks.filter(
            (t) => !(todayMitByTaskId.has(t.id) || t.mitSlot != null) && !isTaskOverdue(t, todayVn)
          )
        : [],
    [tab, todoTasks, todayVn, todayMitByTaskId]
  );

  const upcomingGroups = useMemo(() => {
    if (tab !== 'upcoming') return [];
    const tomorrowList: PlannerTask[] = [];
    const thisWeekList: PlannerTask[] = [];
    const laterList: PlannerTask[] = [];

    const sorted = todoTasks.slice().sort((a, b) => {
      const da = getEffectiveTaskDate(a) ?? '9999-12-31';
      const db = getEffectiveTaskDate(b) ?? '9999-12-31';
      return da.localeCompare(db);
    });

    for (const t of sorted) {
      const d = getEffectiveTaskDate(t);
      if (d === tomorrowVn) tomorrowList.push(t);
      else if (d && d > tomorrowVn && d <= weekEndVn) thisWeekList.push(t);
      else laterList.push(t);
    }

    return [
      { key: 'tomorrow', label: 'Ngày mai', tasks: tomorrowList },
      { key: 'this-week', label: 'Tuần này', tasks: thisWeekList },
      { key: 'later', label: 'Sau đó', tasks: laterList }
    ].filter((g) => g.tasks.length > 0);
  }, [tab, todoTasks, tomorrowVn, weekEndVn]);

  const inspectingTask = useMemo(
    () => (inspectingTaskId ? allTasks.find((t) => t.id === inspectingTaskId) ?? null : null),
    [allTasks, inspectingTaskId]
  );

  const openTaskInspector = (task: PlannerTask) => {
    setInspectingTaskId(task.id);
  };

  const handleToggleDone = (task: PlannerTask) => {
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

  const handleToggleSubtask = (task: PlannerTask, subtaskId: string) => {
    const nextSubtasks = (task.subtasks ?? []).map((s) =>
      s.id === subtaskId ? { ...s, done: !s.done } : s
    );
    updateTask.mutate({ id: task.id, payload: { subtasks: nextSubtasks } });
  };

  const handleStartFocus = (task: PlannerTask) => {
    startFocus({ label: task.title, minutes: 25, targetId: task.id });
  };

  const handleUnschedule = (task: PlannerTask) => {
    updateTask.mutate(
      { id: task.id, payload: { scheduledStart: null, scheduledEnd: null } },
      { onSuccess: () => toast.success(`Đã gỡ khung giờ của "${task.title}"`) }
    );
  };

  const handleRescheduleAllOverdueToday = () => {
    if (overdueTodayTasks.length === 0) return;
    for (const task of overdueTodayTasks) {
      const clearPastSched = Boolean(
        task.scheduledStart && task.scheduledStart.slice(0, 10) !== todayVn
      );
      updateTask.mutate({
        id: task.id,
        payload: {
          dueDateVn: todayVn,
          ...(clearPastSched ? { scheduledStart: null, scheduledEnd: null } : {})
        }
      });
    }
    toast.success(`Đã dời ${overdueTodayTasks.length} việc quá hạn sang hôm nay`);
  };

  const handleRequestDelete = (task: PlannerTask) => {
    const existingEntry = pendingTaskDeletes.get(task.id);
    if (existingEntry) {
      window.clearTimeout(existingEntry.timerId);
    }

    setPendingDeleteIds((prev) => new Set(prev).add(task.id));
    const commit = () => {
      pendingTaskDeletes.delete(task.id);
      void api
        .deleteTask(task.id, { clearMit: true })
        .catch((err) => {
          if ((err as { status?: number })?.status !== 401) {
            toast.error(err instanceof Error ? err.message : 'Không thể xoá việc');
          }
        })
        .finally(() => {
          setPendingDeleteIds((prev) => {
            const next = new Set(prev);
            next.delete(task.id);
            return next;
          });
          void queryClient.invalidateQueries({ queryKey: ['tasks'] });
          void queryClient.invalidateQueries({ queryKey: ['calendar'] });
          void queryClient.invalidateQueries({ queryKey: ['briefing'] });
          void queryClient.invalidateQueries({ queryKey: ['mits'] });
          void queryClient.invalidateQueries({ queryKey: ['habits'] });
        });
    };

    const timerId = window.setTimeout(commit, 5000);
    pendingTaskDeletes.set(task.id, { timerId, commit });

    toast(`Đã xoá "${task.title}"`, {
      duration: 5000,
      action: {
        label: 'Hoàn tác',
        onClick: () => {
          const entry = pendingTaskDeletes.get(task.id);
          if (entry) {
            window.clearTimeout(entry.timerId);
            pendingTaskDeletes.delete(task.id);
          }
          setPendingDeleteIds((prev) => {
            const next = new Set(prev);
            next.delete(task.id);
            return next;
          });
        }
      }
    });
  };

  const handleQuickSetDueDate = (task: PlannerTask, targetDateVn: string, label: string) => {
    const clearPastSched = Boolean(
      task.scheduledStart && task.scheduledStart.slice(0, 10) !== targetDateVn
    );
    updateTask.mutate(
      {
        id: task.id,
        payload: {
          dueDateVn: targetDateVn,
          ...(clearPastSched ? { scheduledStart: null, scheduledEnd: null } : {})
        }
      },
      {
        onSuccess: () => {
          toast.success(`Đã chuyển "${task.title}" sang ${label}`, {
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

  const handleToggleFocus = (task: PlannerTask) => {
    toggleTaskFocus.mutate(task);
  };

  const handleSchedule = (
    task: PlannerTask,
    dateVn: string,
    startHHmm: string,
    endHHmm: string
  ) => {
    let resolvedEndHHmm = endHHmm;
    let endDateVn = dateVn;
    if (endHHmm === startHHmm) {
      const [h, m] = startHHmm.split(':').map(Number);
      const plus60 = Math.min(23 * 60 + 55, (h || 0) * 60 + (m || 0) + 60);
      resolvedEndHHmm = `${String(Math.floor(plus60 / 60)).padStart(2, '0')}:${String(plus60 % 60).padStart(2, '0')}`;
    } else if (endHHmm < startHHmm) {
      endDateVn = addDaysVn(dateVn, 1);
    }
    updateTask.mutate(
      {
        id: task.id,
        payload: {
          dueDateVn: dateVn,
          scheduledStart: `${dateVn}T${startHHmm}`,
          scheduledEnd: `${endDateVn}T${resolvedEndHHmm}`
        }
      },
      {
        onSuccess: () => {
          toast.success(
            `Đã xếp "${task.title}" vào ${formatDdMmVn(dateVn)} ${startHHmm}–${resolvedEndHHmm}`
          );
        }
      }
    );
  };

  const handleDragEnd = (
    list: PlannerTask[],
    event: {
      canceled: boolean;
      operation: {
        source: { id: string | number } | null;
        target: { id: string | number } | null;
      };
    }
  ) => {
    if (event.canceled) return;
    const srcId = String(event.operation.source?.id ?? '');
    const tgtId = String(event.operation.target?.id ?? '');
    if (!srcId || !tgtId || srcId === tgtId) return;

    const oldIdx = list.findIndex((t) => t.id === srcId);
    const newIdx = list.findIndex((t) => t.id === tgtId);
    if (oldIdx === -1 || newIdx === -1) return;

    const reordered = list.slice();
    const [moved] = reordered.splice(oldIdx, 1);
    reordered.splice(newIdx, 0, moved);

    reorderTasks.mutate(reordered.map((t, i) => ({ id: t.id, sortOrder: (i + 1) * 100 })));
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim()) return;
    createProject.mutate(
      {
        domain: projDomain,
        title: projTitle.trim(),
        notes: projNotes.trim()
      },
      {
        onSuccess: () => {
          setProjTitle('');
          setProjNotes('');
          setProjectDialogOpen(false);
        }
      }
    );
  };

  const handleDeleteProjectClick = (projId: string) => {
    if (armedDeleteProjId === projId) {
      if (projDeleteTimerRef.current !== null) {
        window.clearTimeout(projDeleteTimerRef.current);
        projDeleteTimerRef.current = null;
      }
      setArmedDeleteProjId(null);
      deleteProject.mutate(projId);
      return;
    }
    if (projDeleteTimerRef.current !== null) {
      window.clearTimeout(projDeleteTimerRef.current);
    }
    setArmedDeleteProjId(projId);
    projDeleteTimerRef.current = window.setTimeout(() => {
      setArmedDeleteProjId(null);
      projDeleteTimerRef.current = null;
    }, 3000);
  };

  const rowSharedProps = {
    todayVn,
    focusPending: toggleTaskFocus.isPending,
    onToggleDone: handleToggleDone,
    onToggleSubtask: handleToggleSubtask,
    onStartFocus: handleStartFocus,
    onToggleFocus: handleToggleFocus,
    onEditTask: openTaskInspector,
    onQuickSetDueDate: handleQuickSetDueDate,
    onSchedule: handleSchedule,
    onUnschedule: handleUnschedule,
    onChangePriority: (t: PlannerTask, p: TaskPriority) =>
      updateTask.mutate({ id: t.id, payload: { priority: p } }),
    onRequestDelete: handleRequestDelete
  };

  const isTaskFocusingNow = (taskId: string) =>
    focusSession.active && focusSession.targetId === taskId;

  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={(v) => setTab(v as TasksTab)} className="space-y-4">
      <PageHeader
        title="Việc & Dự án"
        description="Gõ tiếng Việt tự nhiên (VD: “mai 9h họp dự án gấp”) · Bấm ★ để ghim tối đa 3 việc Trọng tâm lên đầu ngày."
        actions={
          tab === 'projects' ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setProjectDialogOpen(true)}
              className="shrink-0"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Dự án mới</span>
            </Button>
          ) : undefined
        }
      >
        {/* 1 thanh công cụ thống nhất: View Tabs bên trái · Lọc tìm kiếm & Ưu tiên bên phải */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="overflow-x-auto scrollbar-none scroll-fade-x -mx-1 px-1">
            <TabsList className="w-max sm:w-fit">
              <TabsTrigger value="today" className="gap-1.5 px-2.5 sm:px-3">
                <span>Hôm nay</span>
                {tabCounts.today > 0 && (
                  <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-xs tabular-nums text-ink-secondary">
                    {tabCounts.today}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="inbox" className="gap-1.5 px-2.5 sm:px-3">
                <span>Hộp thư</span>
                {tabCounts.inbox > 0 && (
                  <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-xs tabular-nums text-ink-secondary">
                    {tabCounts.inbox}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="upcoming" className="gap-1.5 px-2.5 sm:px-3">
                <span>Sắp tới</span>
                {tabCounts.upcoming > 0 && (
                  <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-xs tabular-nums text-ink-secondary">
                    {tabCounts.upcoming}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="projects" className="gap-1.5 px-2.5 sm:px-3">
                <span>Dự án</span>
                <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-xs tabular-nums text-ink-secondary">
                  {activeProjects.length}/3
                </span>
              </TabsTrigger>
            </TabsList>
          </div>

          {tab !== 'projects' && (
            <div className="flex flex-row items-center gap-2">
              <div className="relative flex-1 sm:w-60 min-w-0">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Tìm công việc"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm việc theo tên, ghi chú…"
                  className="pl-8 pr-8 h-10 sm:h-8 bg-surface text-base sm:text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Xoá từ khoá tìm kiếm"
                    className="absolute right-0.5 sm:right-1 top-1/2 -translate-y-1/2 size-9 sm:size-7 rounded flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <Select
                selectSize="sm"
                aria-label="Lọc theo mức ưu tiên"
                wrapperClassName="w-32 sm:w-42 shrink-0"
                value={String(priorityFilter)}
                onChange={(e) => {
                  const val = e.target.value;
                  setPriorityFilter(val === 'all' ? 'all' : (Number(val) as TaskPriority));
                }}
              >
                <option value="all">Mọi ưu tiên</option>
                <option value="3">Ưu tiên: Gấp</option>
                <option value="2">Ưu tiên: Cao</option>
                <option value="1">Ưu tiên: Trung bình</option>
                <option value="0">Ưu tiên: Thường</option>
              </Select>
            </div>
          )}
        </div>
      </PageHeader>

      {/* Slim Inline Composer (hidden on Dự án tab) */}
      {tab !== 'projects' && (
        <QuickAddBar
          defaultDueDateVn={
            tab === 'today' ? todayVn : tab === 'upcoming' ? tomorrowVn : null
          }
        />
      )}

        {/* Today, Inbox, Upcoming */}
        {(['today', 'inbox', 'upcoming'] as const).map((tKey) => (
          <TabsContent key={tKey} value={tKey} className="pt-1 space-y-5">
            {tasksQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-5/6 rounded-lg" />
              </div>
            ) : tasksQuery.isError ? (
              <ErrorState
                title="Không tải được danh sách công việc"
                onRetry={() => void tasksQuery.refetch()}
              />
            ) : (
              <div className="space-y-4">
                {todoTasks.length === 0 && (tKey !== 'today' || orphanTodoMits.length === 0) ? (
                  hasActiveFilter ? (
                    <EmptyState
                      compact
                      icon={<Search className="size-4" />}
                      title="Không có việc nào khớp bộ lọc"
                      description="Thử xoá từ khoá hoặc đổi mức ưu tiên để xem toàn bộ danh sách."
                      action={
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setPriorityFilter('all');
                            setSearchQuery('');
                          }}
                        >
                          Xoá bộ lọc
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyState
                      compact
                      icon={<Inbox className="size-4" />}
                      title={
                        tKey === 'today'
                          ? 'Không còn việc nào hôm nay'
                          : tKey === 'inbox'
                            ? 'Hộp thư đang trống'
                            : 'Chưa có việc sắp tới'
                      }
                      description="Gõ nhanh ở khung phía trên để thêm việc kèm ngày giờ và mức ưu tiên."
                    />
                  )
                ) : tKey === 'today' ? (
                  <div className="space-y-4">
                    {/* Nhóm Trọng tâm hôm nay hợp nhất (1 chạm gắn ★, tối đa 3 việc) */}
                    {focusedTodayTasks.length > 0 || orphanTodoMits.length > 0 ? (
                      <section aria-label="Trọng tâm hôm nay" className="space-y-2">
                        <div className="flex items-center justify-between gap-2 px-0.5">
                          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent">
                            <Star className="size-3.5 fill-current shrink-0" aria-hidden="true" />
                            <span>Trọng tâm hôm nay</span>
                          </h2>
                          <span className="font-mono text-xs tabular-nums text-ink-muted">
                            {mitsToday.length}/3
                          </span>
                        </div>
                        <div className="rounded-xl border border-border bg-surface/92 shadow-elevated divide-y divide-border/65 overflow-hidden">
                          {focusedTodayTasks.map((task) => (
                            <TaskRowInner
                              key={task.id}
                              task={task}
                              isFocused
                              isFocusingNow={isTaskFocusingNow(task.id)}
                              projectTitle={
                                task.projectId ? projectMap.get(task.projectId) : undefined
                              }
                              {...rowSharedProps}
                            />
                          ))}
                          {orphanTodoMits.map((mit) => (
                            <div
                              key={mit.id}
                              data-testid={`mit-orphan-row-${mit.slot}`}
                              className="border-l-2 border-l-accent bg-accent-soft/18 pl-3 pr-3.5 py-2.5 flex items-center gap-2.5"
                            >
                              <Checkbox
                                aria-label={`Hoàn thành việc ${mit.title}`}
                                checked={mit.status === 'done'}
                                onCheckedChange={(val) =>
                                  toggleMit.mutate({
                                    id: mit.id,
                                    status: val ? 'done' : 'todo'
                                  })
                                }
                              />
                              <div className="flex-1 min-w-0">
                                <span className="text-sm font-medium text-ink block truncate">
                                  {mit.title}
                                </span>
                                <span className="inline-flex items-center gap-1.5 mt-0.5">
                                  <Badge
                                    variant="outline"
                                    className="text-xs h-5 px-1.5 font-medium border-accent/40 bg-accent-soft/70 text-accent-soft-fg"
                                  >
                                    Trọng tâm
                                  </Badge>
                                  {mit.projectTitle && (
                                    <Badge variant="outline" className="text-xs h-5 px-1.5">
                                      {mit.projectTitle}
                                    </Badge>
                                  )}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => deleteMit.mutate({ id: mit.id, keepTask: true })}
                                aria-label={`Bỏ Trọng tâm: ${mit.title}`}
                                title="Bỏ khỏi Trọng tâm hôm nay"
                                className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 rounded-md inline-flex items-center justify-center text-accent bg-accent-soft/75 hover:bg-accent-soft cursor-pointer shrink-0"
                              >
                                <Star className="size-4 fill-current" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : (
                      <p className="text-xs text-ink-muted px-1 flex items-center gap-1.5">
                        <Star className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                        <span>Bấm ★ ở tối đa 3 việc quan trọng nhất để ghim lên đầu ngày.</span>
                      </p>
                    )}

                    {/* Overdue section with 1-tap reschedule all */}
                    {overdueTodayTasks.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-danger/30 bg-status-danger-soft/35 px-3 py-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-status-danger-fg">
                            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>Quá hạn ({overdueTodayTasks.length})</span>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={handleRescheduleAllOverdueToday}
                            disabled={updateTask.isPending}
                            className="bg-surface text-ink min-h-8 sm:min-h-7"
                          >
                            <CalendarClock className="size-3.5 text-accent" aria-hidden="true" />
                            <span>Dời hết sang hôm nay</span>
                          </Button>
                        </div>
                        <div className="rounded-xl border border-border bg-surface/92 shadow-elevated divide-y divide-border/65 overflow-hidden">
                          {overdueTodayTasks.map((task) => (
                            <TaskRowInner
                              key={task.id}
                              task={task}
                              isFocused={isTaskFocusedToday(task)}
                              isFocusingNow={isTaskFocusingNow(task.id)}
                              projectTitle={
                                task.projectId ? projectMap.get(task.projectId) : undefined
                              }
                              {...rowSharedProps}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Today's active tasks (sortable) */}
                    {currentTodayTasks.length > 0 && (
                      <DragDropProvider
                        onDragEnd={(ev) => handleDragEnd(currentTodayTasks, ev)}
                      >
                        <div className="rounded-xl border border-border bg-surface/92 shadow-elevated divide-y divide-border/65 overflow-hidden">
                          {currentTodayTasks.map((task, idx) => (
                            <SortableTaskRow
                              key={task.id}
                              task={task}
                              index={idx}
                              isFocused={isTaskFocusedToday(task)}
                              isFocusingNow={isTaskFocusingNow(task.id)}
                              projectTitle={
                                task.projectId ? projectMap.get(task.projectId) : undefined
                              }
                              {...rowSharedProps}
                            />
                          ))}
                        </div>
                      </DragDropProvider>
                    )}
                  </div>
                ) : tKey === 'upcoming' ? (
                  <div className="space-y-4">
                    {upcomingGroups.map((group) => (
                      <div key={group.key} className="space-y-1.5">
                        <div className="flex items-center gap-2 px-0.5">
                          <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-ink-muted">
                            {group.label}
                          </h2>
                          <span className="font-mono text-xs text-ink-muted tabular-nums">
                            ({group.tasks.length})
                          </span>
                        </div>
                        <div className="rounded-xl border border-border bg-surface/92 shadow-elevated divide-y divide-border/65 overflow-hidden">
                          {group.tasks.map((task) => (
                            <TaskRowInner
                              key={task.id}
                              task={task}
                              isFocused={isTaskFocusedToday(task)}
                              isFocusingNow={isTaskFocusingNow(task.id)}
                              projectTitle={
                                task.projectId ? projectMap.get(task.projectId) : undefined
                              }
                              {...rowSharedProps}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <DragDropProvider onDragEnd={(ev) => handleDragEnd(todoTasks, ev)}>
                    <div className="rounded-xl border border-border bg-surface/92 shadow-elevated divide-y divide-border/65 overflow-hidden">
                      {todoTasks.map((task, idx) => (
                        <SortableTaskRow
                          key={task.id}
                          task={task}
                          index={idx}
                          isFocused={isTaskFocusedToday(task)}
                          isFocusingNow={isTaskFocusingNow(task.id)}
                          projectTitle={
                            task.projectId ? projectMap.get(task.projectId) : undefined
                          }
                          {...rowSharedProps}
                        />
                      ))}
                    </div>
                  </DragDropProvider>
                )}

                {(doneTasks.length > 0 || (tKey === 'today' && orphanDoneMits.length > 0)) && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowCompleted((s) => !s)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink py-1.5 cursor-pointer"
                    >
                      {showCompleted ? (
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                      )}
                      <span>
                        Đã hoàn thành (
                        {doneTasks.length + (tKey === 'today' ? orphanDoneMits.length : 0)})
                      </span>
                    </button>
                    {showCompleted && (
                      <div className="rounded-xl border border-border bg-surface/85 divide-y divide-border/65 overflow-hidden mt-1.5">
                        {doneTasks.map((task) => (
                          <TaskRowInner
                            key={task.id}
                            task={task}
                            isFocused={isTaskFocusedToday(task)}
                            projectTitle={
                              task.projectId ? projectMap.get(task.projectId) : undefined
                            }
                            {...rowSharedProps}
                          />
                        ))}
                        {tKey === 'today' &&
                          orphanDoneMits.map((mit) => (
                            <div
                              key={mit.id}
                              className="bg-surface-2/25 px-3.5 py-2.5 flex items-center gap-2.5"
                            >
                              <Checkbox
                                aria-label={`Hoàn thành việc ${mit.title}`}
                                checked
                                onCheckedChange={() =>
                                  toggleMit.mutate({ id: mit.id, status: 'todo' })
                                }
                              />
                              <span className="flex-1 min-w-0 text-sm font-medium line-through text-ink-muted truncate">
                                {mit.title}
                              </span>
                              <Badge
                                variant="outline"
                                className="text-xs h-5 px-1.5 border-accent/35 text-accent-soft-fg bg-accent-soft/50 shrink-0"
                              >
                                Trọng tâm
                              </Badge>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </TabsContent>
        ))}

        {/* Projects (WIP <= 3) */}
        <TabsContent value="projects" className="pt-1 space-y-4">
          <div>
            <h2 className="font-display text-lg font-normal text-ink">
              Dự án đang chạy ({activeProjects.length}/3)
            </h2>
            <p className="text-xs text-ink-muted">
              Giới hạn tối đa 3 dự án chạy song song để giữ tập trung.
            </p>
          </div>

          {projectsQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-32 w-full rounded-xl" />
              <Skeleton className="h-32 w-full rounded-xl" />
            </div>
          ) : projectsQuery.isError ? (
            <ErrorState
              title="Không tải được danh sách dự án"
              onRetry={() => void projectsQuery.refetch()}
            />
          ) : projects.length === 0 ? (
            <EmptyState
              icon={<FolderKanban className="size-5" />}
              title="Chưa có dự án nào"
              description="Tạo tối đa 3 dự án đang chạy cùng lúc để gom các đầu việc liên quan."
              action={
                <Button type="button" onClick={() => setProjectDialogOpen(true)}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Dự án mới</span>
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {projects.map((p) => {
                const linkedTasks = allTasks.filter(
                  (t) => t.projectId === p.id && t.status !== 'archived'
                );
                const doneCount = linkedTasks.filter((t) => t.status === 'done').length;
                const progressPct =
                  linkedTasks.length > 0 ? Math.round((doneCount / linkedTasks.length) * 100) : 0;
                const isDeleteArmed = armedDeleteProjId === p.id;

                return (
                  <Card key={p.id}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-ink">{p.title}</span>
                            <Badge
                              variant={p.status === 'active' ? 'default' : 'secondary'}
                              className="text-xs"
                            >
                              {p.status === 'active'
                                ? 'Đang chạy'
                                : p.status === 'paused'
                                  ? 'Tạm dừng'
                                  : p.status === 'completed'
                                    ? 'Hoàn thành'
                                    : 'Lưu trữ'}
                            </Badge>
                            <Badge variant="outline" className="text-xs">
                              {p.domain === 'work'
                                ? 'Công việc'
                                : p.domain === 'content'
                                  ? 'Nội dung'
                                  : 'Cá nhân'}
                            </Badge>
                          </div>
                          {p.notes && <p className="text-xs text-ink-muted">{p.notes}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {p.status === 'active' ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() =>
                                updateProject.mutate({ id: p.id, payload: { status: 'paused' } })
                              }
                            >
                              <PauseCircle className="size-3.5" aria-hidden="true" />
                              <span>Tạm dừng</span>
                            </Button>
                          ) : (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() =>
                                updateProject.mutate({ id: p.id, payload: { status: 'active' } })
                              }
                            >
                              <PlayCircle className="size-3.5" aria-hidden="true" />
                              <span>Mở lại</span>
                            </Button>
                          )}
                          {p.status !== 'completed' && (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() =>
                                updateProject.mutate({ id: p.id, payload: { status: 'completed' } })
                              }
                            >
                              <CheckCircle2 className="size-3.5" aria-hidden="true" />
                              <span>Xong</span>
                            </Button>
                          )}
                          <Button
                            size="xs"
                            variant={isDeleteArmed ? 'destructive' : 'ghost'}
                            className={cn(
                              'min-h-8 sm:min-h-7',
                              !isDeleteArmed && 'text-ink-muted hover:text-status-danger-fg'
                            )}
                            onClick={() => handleDeleteProjectClick(p.id)}
                            aria-label={
                              isDeleteArmed
                                ? `Xác nhận xoá dự án ${p.title}`
                                : `Xoá dự án ${p.title}`
                            }
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            <span>{isDeleteArmed ? 'Xoá thật?' : 'Xoá'}</span>
                          </Button>
                        </div>
                      </div>

                      {/* Progress bar per project */}
                      {linkedTasks.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-ink-muted">
                            <span>
                              {doneCount}/{linkedTasks.length} việc xong
                            </span>
                            <span>{progressPct}%</span>
                          </div>
                          <div
                            className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden"
                            role="progressbar"
                            aria-label={`Tiến độ dự án ${p.title}`}
                            aria-valuenow={progressPct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <div
                              className={cn(
                                'h-full rounded-full transition-[width] duration-180 ease-[var(--ease-spring-out)]',
                                progressPct === 100 ? 'bg-status-success' : 'bg-accent'
                              )}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {linkedTasks.length > 0 && (
                        <div className="border-t border-border divide-y divide-border/60">
                          {linkedTasks.map((t) => {
                            const done = t.status === 'done';
                            return (
                              <div
                                key={t.id}
                                className="flex items-center justify-between gap-2 text-xs py-2 hover:bg-surface-2/40 px-1 rounded-sm transition-colors"
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <Checkbox
                                    aria-label={`Hoàn thành việc ${t.title}`}
                                    checked={done}
                                    onCheckedChange={() => handleToggleDone(t)}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => openTaskInspector(t)}
                                    className={cn(
                                      'truncate font-medium text-left hover:text-accent cursor-pointer',
                                      done ? 'line-through text-ink-muted' : 'text-ink'
                                    )}
                                  >
                                    {t.title}
                                  </button>
                                </div>
                                {t.dueDateVn && (
                                  <span className="font-mono text-xs text-ink-muted shrink-0">
                                    {formatDdMmVn(t.dueDateVn)}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Inline Quick-Add inside each active project card */}
                      {p.status === 'active' && (
                        <div className="pt-1 border-t border-border/70">
                          <QuickAddBar
                            compact
                            defaultProjectId={p.id}
                            defaultDueDateVn={null}
                            placeholder={`Thêm việc nhanh vào "${p.title}"…`}
                          />
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Slide-over Task Inspector Sheet */}
      <TaskInspectorSheet
        task={inspectingTask}
        open={Boolean(inspectingTask)}
        onOpenChange={(open) => {
          if (!open) setInspectingTaskId(null);
        }}
        onRequestDelete={handleRequestDelete}
      />

      {/* Create Project Dialog */}
      <Dialog open={projectDialogOpen} onOpenChange={setProjectDialogOpen}>
        <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-normal text-ink">
              Dự án mới ({activeProjects.length}/3)
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateProject} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="proj-title">Tên dự án</Label>
              <Input
                id="proj-title"
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                placeholder="VD: Hoàn thiện portfolio IT"
                autoFocus
                className="bg-bg"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="proj-domain">Mảng</Label>
              <Select
                id="proj-domain"
                value={projDomain}
                onChange={(e) => setProjDomain(e.target.value as ProjectDomain)}
              >
                <option value="work">Công việc / IT</option>
                <option value="content">Nội dung</option>
                <option value="personal">Cá nhân</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="proj-notes">Ghi chú (tuỳ chọn)</Label>
              <Input
                id="proj-notes"
                value={projNotes}
                onChange={(e) => setProjNotes(e.target.value)}
                placeholder="Kết quả đầu ra…"
                className="bg-bg"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setProjectDialogOpen(false)}
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={createProject.isPending || !projTitle.trim()}>
                Thêm dự án
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
