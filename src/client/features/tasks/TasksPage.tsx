import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  GripVertical,
  Inbox,
  MoreHorizontal,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import { DragDropProvider, useSortable } from '@/lib/dnd-adapter';
import { api } from '@/lib/api';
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import { formatTaskPriorityLabel } from '../../../shared/nl-parse';
import type { PlannerTask, ProjectDomain, TaskPriority } from '../../../shared/types';
import { MitBlock } from './MitBlock';
import { QuickAddBar } from './QuickAddBar';
import {
  useCreateProject,
  useDeleteProject,
  useDeleteTask,
  useProjects,
  useReorderTasks,
  useTasks,
  useUpdateProject,
  useUpdateTask,
  useUpsertMit
} from './queries';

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

interface TaskRowBaseProps {
  task: PlannerTask;
  projectTitle?: string;
  todayVn: string;
  canPromoteMit?: boolean;
  onToggleDone: (task: PlannerTask) => void;
  onQuickSetDueDate?: (task: PlannerTask, targetDateVn: string, label: string) => void;
  onPromoteToMit?: (task: PlannerTask) => void;
  onSchedule: (task: PlannerTask, dateVn: string, startHHmm: string, endHHmm: string) => void;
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
  canPromoteMit = false,
  onToggleDone,
  onQuickSetDueDate,
  onPromoteToMit,
  onSchedule,
  onChangePriority,
  onRequestDelete,
  containerRef,
  handleRef,
  isDragging = false,
  sortable = false
}: TaskRowBaseProps) {
  const [schedDate, setSchedDate] = useState(task.dueDateVn || todayVn);
  const [schedStart, setSchedStart] = useState(task.scheduledStart?.slice(11, 16) || '09:00');
  const [schedEnd, setSchedEnd] = useState(task.scheduledEnd?.slice(11, 16) || '10:00');
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<'actions' | 'schedule'>('actions');

  const isDone = task.status === 'done';
  const isOverdue = !isDone && Boolean(task.dueDateVn && task.dueDateVn < todayVn);
  const prio = PRIORITY_META[task.priority];

  const handleMenuOpenChange = (open: boolean) => {
    setMenuOpen(open);
    if (!open) setMenuView('actions');
  };

  return (
    <div
      ref={containerRef}
      data-testid={`task-row-${task.id}`}
      className={cn(
        'rounded-lg border border-border bg-surface px-3 py-2.5 flex items-start gap-2.5 transition-colors duration-180',
        isDragging && 'opacity-50 ring-2 ring-accent',
        isDone && 'bg-surface-2/50'
      )}
    >
      {sortable && (
        <button
          ref={handleRef}
          type="button"
          aria-label={`Kéo sắp xếp ${task.title}`}
          className="text-ink-muted hover:text-ink cursor-grab active:cursor-grabbing shrink-0 touch-none mt-1"
        >
          <GripVertical className="size-4" />
        </button>
      )}

      <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer py-0.5 min-h-10 sm:min-h-8">
        <Checkbox
          className="mt-0.5"
          aria-label={`Hoàn thành việc ${task.title}`}
          checked={isDone}
          onCheckedChange={() => onToggleDone(task)}
        />

        <span className="flex-1 min-w-0 block">
          <span
            className={cn(
              'text-sm font-medium block line-clamp-2 break-words leading-snug transition-colors',
              isDone ? 'line-through text-ink-muted' : 'text-ink'
            )}
          >
            {task.title}
          </span>
          {(task.priority > 0 ||
            isOverdue ||
            task.mitSlot ||
            projectTitle ||
            task.dueDateVn ||
            task.scheduledStart) && (
            <span className="flex items-center gap-1.5 text-[11px] text-ink-muted mt-1 flex-wrap">
              {task.priority > 0 && (
                <Badge
                  variant="outline"
                  className={cn('text-[10px] h-5 px-1.5 font-medium', prio.cls)}
                >
                  {prio.label}
                </Badge>
              )}
              {isOverdue && (
                <Badge
                  variant="outline"
                  className="text-[10px] h-5 px-1.5 text-status-danger-fg bg-status-danger-soft border-status-danger/35"
                >
                  Quá hạn
                </Badge>
              )}
              {task.mitSlot && (
                <Badge variant="secondary" className="text-[10px] font-mono h-5 px-1.5">
                  MIT #{task.mitSlot}
                </Badge>
              )}
              {projectTitle && (
                <Badge variant="outline" className="text-[10px] h-5 px-1.5">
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
                  <Clock className="size-3" />
                  {task.scheduledStart.slice(11, 16)}–{task.scheduledEnd.slice(11, 16)}
                </span>
              )}
            </span>
          )}
        </span>
      </label>

      {/* Nút 1 chạm: Hôm nay / Mai trực tiếp trên hàng việc (không cần mở menu) */}
      {!isDone && onQuickSetDueDate && (
        <div className="flex items-center gap-1 shrink-0 pt-0.5">
          {!task.dueDateVn || isOverdue || task.dueDateVn > todayVn ? (
            <button
              type="button"
              onClick={() => onQuickSetDueDate(task, todayVn, 'hôm nay')}
              className="min-h-8 sm:min-h-7 px-2 rounded-md border border-border bg-bg text-[11px] font-medium text-ink-secondary hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg cursor-pointer transition-colors"
              title="Đưa vào danh sách Hôm nay"
            >
              Hôm nay
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onQuickSetDueDate(task, addDaysVn(todayVn, 1), 'ngày mai')}
              className="min-h-8 sm:min-h-7 px-2 rounded-md border border-border bg-bg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-2 cursor-pointer transition-colors"
              title="Dời sang ngày mai"
            >
              Mai
            </button>
          )}
        </div>
      )}

      <Popover open={menuOpen} onOpenChange={handleMenuOpenChange}>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label={`Tuỳ chọn cho việc ${task.title}`}
              title="Tuỳ chọn"
              className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 -mr-1.5 -my-1 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-2 cursor-pointer shrink-0"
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
                <p className="text-[11px] font-medium text-ink-muted flex items-center gap-1.5">
                  <Flag className="size-3" />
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
                {!isDone && canPromoteMit && !task.mitSlot && onPromoteToMit && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onPromoteToMit(task);
                    }}
                    className="w-full min-h-10 sm:min-h-8 px-2 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left"
                  >
                    <ArrowUpRight className="size-3.5 text-accent shrink-0" />
                    <span>Đưa lên việc trọng tâm (MIT)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMenuView('schedule')}
                  aria-label={`Xếp lịch cho ${task.title}`}
                  className="w-full min-h-10 sm:min-h-8 px-2 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left"
                >
                  <CalendarPlus className="size-3.5 text-ink-muted shrink-0" />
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
                  <Trash2 className="size-3.5 shrink-0" />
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
                  <ChevronLeft className="size-3.5" />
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
                        'min-h-8 rounded-md border text-[11px] font-medium cursor-pointer transition-colors',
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
                <Button
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    onSchedule(task, schedDate, schedStart, schedEnd);
                    handleMenuOpenChange(false);
                  }}
                >
                  Lưu lịch
                </Button>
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
  const todayVn = useTodayVn();
  const [tab, setTab] = useState<TasksTab>('today');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');
  const [showCompleted, setShowCompleted] = useState(false);

  // Delayed 5s delete with Undo + keepalive flush on tab close/unmount
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(new Set());
  const deleteTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const flushPendingDeletes = () => {
      if (deleteTimersRef.current.size === 0) return;
      const ids = Array.from(deleteTimersRef.current.keys());
      for (const timerId of deleteTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      deleteTimersRef.current.clear();
      for (const id of ids) {
        void fetch(`/api/tasks/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          keepalive: true
        }).catch(() => {});
      }
    };

    window.addEventListener('pagehide', flushPendingDeletes);
    return () => {
      window.removeEventListener('pagehide', flushPendingDeletes);
      flushPendingDeletes();
    };
  }, []);

  // New project dialog
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projDomain, setProjDomain] = useState<ProjectDomain>('work');
  const [projNotes, setProjNotes] = useState('');

  const tasksQuery = useTasks();
  const projectsQuery = useProjects();
  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today', todayVn],
    queryFn: () => api.getTodayBriefing()
  });

  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const reorderTasks = useReorderTasks();
  const upsertMit = useUpsertMit();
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

  const filteredByTab = useMemo(() => {
    const byPrio =
      priorityFilter === 'all'
        ? allTasks
        : allTasks.filter((t) => t.priority === priorityFilter);

    if (tab === 'inbox') {
      return byPrio.filter((t) => !t.dueDateVn && !t.projectId && !t.scheduledStart);
    }
    if (tab === 'today') {
      return byPrio.filter((t) => {
        const isTodayMatch = t.dueDateVn === todayVn || t.scheduledStart?.startsWith(todayVn);
        const isOverdueTodo =
          t.status === 'todo' &&
          ((Boolean(t.dueDateVn) && t.dueDateVn! < todayVn) ||
            (Boolean(t.scheduledStart) && t.scheduledStart!.slice(0, 10) < todayVn));
        return isTodayMatch || isOverdueTodo;
      });
    }
    if (tab === 'upcoming') {
      return byPrio.filter((t) => {
        if (t.dueDateVn && t.dueDateVn > todayVn) return true;
        if (!t.dueDateVn && t.scheduledStart && t.scheduledStart.slice(0, 10) > todayVn)
          return true;
        return false;
      });
    }
    return byPrio;
  }, [allTasks, priorityFilter, tab, todayVn]);

  const todayMitTaskIds = useMemo(() => {
    const ids = new Set<string>();
    for (const m of briefingQuery.data?.mits ?? []) {
      if (m.taskId) ids.add(m.taskId);
    }
    return ids;
  }, [briefingQuery.data?.mits]);

  const todoTasks = useMemo(
    () =>
      filteredByTab.filter(
        (t) => t.status === 'todo' && !(tab === 'today' && todayMitTaskIds.has(t.id))
      ),
    [filteredByTab, tab, todayMitTaskIds]
  );
  const doneTasks = useMemo(
    () => filteredByTab.filter((t) => t.status === 'done'),
    [filteredByTab]
  );

  const handleToggleDone = (task: PlannerTask) => {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    updateTask.mutate({ id: task.id, payload: { status: nextStatus } });
    if (nextStatus === 'done') {
      toast.success(`Đã xong "${task.title}"`, {
        action: {
          label: 'Hoàn tác',
          onClick: () => updateTask.mutate({ id: task.id, payload: { status: 'todo' } })
        }
      });
    }
  };

  const handleRequestDelete = (task: PlannerTask) => {
    setPendingDeleteIds((prev) => new Set(prev).add(task.id));
    const timerId = window.setTimeout(() => {
      deleteTimersRef.current.delete(task.id);
      deleteTask.mutate(task.id);
      setPendingDeleteIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }, 5000);
    deleteTimersRef.current.set(task.id, timerId);

    toast(`Đã xoá "${task.title}"`, {
      duration: 5000,
      action: {
        label: 'Hoàn tác',
        onClick: () => {
          const existing = deleteTimersRef.current.get(task.id);
          if (existing) {
            window.clearTimeout(existing);
            deleteTimersRef.current.delete(task.id);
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

  const handlePromoteTaskToMit = (task: PlannerTask) => {
    const existingMits = briefingQuery.data?.mits ?? [];
    const usedSlots = new Set(existingMits.map((m) => m.slot));
    const freeSlot = ([1, 2, 3] as const).find((s) => !usedSlots.has(s));
    if (!freeSlot) {
      toast.info('Đã đủ 3 việc trọng tâm (MIT) hôm nay.');
      return;
    }
    upsertMit.mutate({
      slot: freeSlot,
      title: task.title.slice(0, 160),
      dateVn: todayVn,
      projectId: task.projectId,
      taskId: task.id,
      autoCreateTask: false
    });
  };

  const handleSchedule = (
    task: PlannerTask,
    dateVn: string,
    startHHmm: string,
    endHHmm: string
  ) => {
    const endDateVn = endHHmm <= startHHmm ? addDaysVn(dateVn, 1) : dateVn;
    updateTask.mutate(
      {
        id: task.id,
        payload: {
          dueDateVn: dateVn,
          scheduledStart: `${dateVn}T${startHHmm}`,
          scheduledEnd: `${endDateVn}T${endHHmm}`
        }
      },
      {
        onSuccess: () => {
          toast.success(
            `Đã xếp "${task.title}" vào ${formatDdMmVn(dateVn)} ${startHHmm}–${endHHmm}`
          );
        }
      }
    );
  };

  const handleDragEnd = (event: {
    canceled: boolean;
    operation: {
      source: { id: string | number } | null;
      target: { id: string | number } | null;
    };
  }) => {
    if (event.canceled) return;
    const srcId = String(event.operation.source?.id ?? '');
    const tgtId = String(event.operation.target?.id ?? '');
    if (!srcId || !tgtId || srcId === tgtId) return;

    const oldIdx = todoTasks.findIndex((t) => t.id === srcId);
    const newIdx = todoTasks.findIndex((t) => t.id === tgtId);
    if (oldIdx === -1 || newIdx === -1) return;

    const reordered = todoTasks.slice();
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

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-5">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
          Việc &amp; Dự án
        </h1>
        {tab === 'projects' && (
          <Button
            type="button"
            onClick={() => setProjectDialogOpen(true)}
            className="min-h-10"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Dự án mới ({activeProjects.length}/3)</span>
          </Button>
        )}
      </header>

      <QuickAddBar defaultDueDateVn={tab === 'today' ? todayVn : null} />

      <Tabs value={tab} onValueChange={(v) => setTab(v as TasksTab)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="today">Hôm nay</TabsTrigger>
            <TabsTrigger value="inbox">Hộp thư</TabsTrigger>
            <TabsTrigger value="upcoming">Sắp tới</TabsTrigger>
            <TabsTrigger value="projects">Dự án ({activeProjects.length}/3)</TabsTrigger>
          </TabsList>

          {tab !== 'projects' && (
            <div
              className="flex items-center gap-1 flex-wrap"
              role="group"
              aria-label="Lọc ưu tiên"
            >
              {(['all', 3, 2, 1, 0] as const).map((p) => (
                <button
                  key={String(p)}
                  type="button"
                  onClick={() => setPriorityFilter(p)}
                  aria-pressed={priorityFilter === p}
                  className={cn(
                    'rounded-md border px-2.5 h-8 text-xs font-medium transition-colors cursor-pointer',
                    priorityFilter === p
                      ? 'border-accent bg-accent-soft text-accent-soft-fg'
                      : 'border-border bg-surface text-ink-muted hover:text-ink'
                  )}
                >
                  {p === 'all' ? 'Tất cả' : PRIORITY_META[p].label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Today, Inbox, Upcoming share the draggable list */}
        {(['today', 'inbox', 'upcoming'] as const).map((tKey) => (
          <TabsContent key={tKey} value={tKey} className="pt-4 space-y-5">
            {tKey === 'today' && (
              <MitBlock
                dateVn={todayVn}
                isToday
                loading={briefingQuery.isLoading}
                isError={briefingQuery.isError}
                onRetry={() => void briefingQuery.refetch()}
                mits={briefingQuery.data?.mits ?? []}
                tasks={allTasks}
                activeProjects={activeProjects}
              />
            )}

            {tasksQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
              </div>
            ) : (
              <div className="space-y-3">
                {todoTasks.length === 0 ? (
                  tKey === 'today' && (briefingQuery.data?.mits?.length ?? 0) > 0 ? null : (
                    <Card>
                      <CardContent className="py-10 flex flex-col items-center text-center gap-2">
                        <Inbox className="size-7 text-ink-muted" />
                        <p className="text-sm text-ink-secondary">
                          {tKey === 'today'
                            ? 'Không còn việc nào hôm nay.'
                            : tKey === 'inbox'
                              ? 'Hộp thư đang trống.'
                              : 'Chưa có việc sắp tới.'}
                        </p>
                      </CardContent>
                    </Card>
                  )
                ) : (
                  <DragDropProvider onDragEnd={handleDragEnd}>
                    <div className="space-y-2">
                      {todoTasks.map((task, idx) => (
                        <SortableTaskRow
                          key={task.id}
                          task={task}
                          index={idx}
                          projectTitle={task.projectId ? projectMap.get(task.projectId) : undefined}
                          todayVn={todayVn}
                          canPromoteMit={(briefingQuery.data?.mits?.length ?? 0) < 3}
                          onToggleDone={handleToggleDone}
                          onQuickSetDueDate={handleQuickSetDueDate}
                          onPromoteToMit={handlePromoteTaskToMit}
                          onSchedule={handleSchedule}
                          onChangePriority={(t, p) =>
                            updateTask.mutate({ id: t.id, payload: { priority: p } })
                          }
                          onRequestDelete={handleRequestDelete}
                        />
                      ))}
                    </div>
                  </DragDropProvider>
                )}

                {doneTasks.length > 0 && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setShowCompleted((s) => !s)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink py-1 cursor-pointer"
                    >
                      {showCompleted ? (
                        <ChevronDown className="size-3.5" />
                      ) : (
                        <ChevronRight className="size-3.5" />
                      )}
                      <span>Đã hoàn thành ({doneTasks.length})</span>
                    </button>
                    {showCompleted && (
                      <div className="space-y-2 mt-2">
                        {doneTasks.map((task) => (
                          <TaskRowInner
                            key={task.id}
                            task={task}
                            projectTitle={
                              task.projectId ? projectMap.get(task.projectId) : undefined
                            }
                            todayVn={todayVn}
                            onToggleDone={handleToggleDone}
                            onSchedule={handleSchedule}
                            onChangePriority={(t, p) =>
                              updateTask.mutate({ id: t.id, payload: { priority: p } })
                            }
                            onRequestDelete={handleRequestDelete}
                          />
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
        <TabsContent value="projects" className="pt-4 space-y-3">
          {projects.length === 0 ? (
            <Card>
              <CardContent className="py-10 flex flex-col items-center text-center gap-3">
                <p className="text-sm text-ink-secondary">
                  Chưa có dự án nào (tối đa 3 dự án chạy cùng lúc).
                </p>
                <Button type="button" onClick={() => setProjectDialogOpen(true)}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Dự án mới</span>
                </Button>
              </CardContent>
            </Card>
          ) : (
            projects.map((p) => {
              const linkedTasks = allTasks.filter(
                (t) => t.projectId === p.id && t.status !== 'archived'
              );
              return (
                <Card key={p.id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-ink">{p.title}</span>
                          <Badge
                            variant={p.status === 'active' ? 'default' : 'secondary'}
                            className="text-[11px]"
                          >
                            {p.status === 'active'
                              ? 'Đang chạy'
                              : p.status === 'paused'
                                ? 'Tạm dừng'
                                : p.status === 'completed'
                                  ? 'Hoàn thành'
                                  : 'Lưu trữ'}
                          </Badge>
                          <Badge variant="outline" className="text-[11px]">
                            {p.domain === 'work'
                              ? 'Công việc'
                              : p.domain === 'content'
                                ? 'Nội dung'
                                : 'Cá nhân'}
                          </Badge>
                          {linkedTasks.length > 0 && (
                            <span className="text-[11px] font-mono text-ink-muted">
                              {linkedTasks.filter((t) => t.status === 'done').length}/
                              {linkedTasks.length} việc
                            </span>
                          )}
                        </div>
                        {p.notes && <p className="text-xs text-ink-muted">{p.notes}</p>}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {p.status === 'active' ? (
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() =>
                              updateProject.mutate({ id: p.id, payload: { status: 'paused' } })
                            }
                          >
                            <PauseCircle className="size-3.5" />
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
                            <PlayCircle className="size-3.5" />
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
                            <CheckCircle2 className="size-3.5" />
                            <span>Xong</span>
                          </Button>
                        )}
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
                          onClick={() => deleteProject.mutate(p.id)}
                          aria-label={`Xoá dự án ${p.title}`}
                        >
                          <Trash2 className="size-3.5 text-status-danger" />
                        </Button>
                      </div>
                    </div>

                    {linkedTasks.length > 0 && (
                      <div className="border-t border-border pt-2.5 space-y-1.5">
                        {linkedTasks.map((t) => {
                          const done = t.status === 'done';
                          return (
                            <div
                              key={t.id}
                              className="flex items-center justify-between gap-2 text-xs rounded-md bg-bg px-2.5 py-1.5 border border-border/70"
                            >
                              <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                                <Checkbox
                                  aria-label={`Hoàn thành việc ${t.title}`}
                                  checked={done}
                                  onCheckedChange={() => handleToggleDone(t)}
                                />
                                <span
                                  className={cn(
                                    'truncate font-medium',
                                    done ? 'line-through text-ink-muted' : 'text-ink'
                                  )}
                                >
                                  {t.title}
                                </span>
                              </label>
                              {t.dueDateVn && (
                                <span className="font-mono text-[11px] text-ink-muted shrink-0">
                                  {t.dueDateVn}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>
      </Tabs>

      {/* Create Project Dialog */}
      <Dialog open={projectDialogOpen} onOpenChange={setProjectDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dự án mới ({activeProjects.length}/3)</DialogTitle>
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
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="proj-domain">Mảng</Label>
              <select
                id="proj-domain"
                value={projDomain}
                onChange={(e) => setProjDomain(e.target.value as ProjectDomain)}
                className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
              >
                <option value="work">Công việc / IT</option>
                <option value="content">Nội dung</option>
                <option value="personal">Cá nhân</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="proj-notes">Ghi chú (tuỳ chọn)</Label>
              <Input
                id="proj-notes"
                value={projNotes}
                onChange={(e) => setProjNotes(e.target.value)}
                placeholder="Kết quả đầu ra…"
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
