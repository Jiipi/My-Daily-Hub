import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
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
  MoreHorizontal,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  Trash2,
  X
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
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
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
  canPromoteMit?: boolean;
  onToggleDone: (task: PlannerTask) => void;
  onEditTask: (task: PlannerTask) => void;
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
  onEditTask,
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
  const isOverdue = isTaskOverdue(task, todayVn);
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
        'rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2.5 flex items-start gap-2.5 transition-colors duration-180',
        isDragging && 'opacity-50 ring-2 ring-accent',
        isDone && 'bg-surface-2/50'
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

      <button
        type="button"
        onClick={() => onEditTask(task)}
        className="flex-1 min-w-0 text-left py-0.5 cursor-pointer group"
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
                <Clock className="size-3" aria-hidden="true" />
                {task.scheduledStart.slice(11, 16)}–{task.scheduledEnd.slice(11, 16)}
              </span>
            )}
          </span>
        )}
      </button>

      {/* Nút 1 chạm: Hôm nay / Mai trực tiếp trên hàng việc (không cần mở menu) */}
      {!isDone && onQuickSetDueDate && (
        <div className="flex items-center gap-1 shrink-0 pt-0.5">
          {!task.dueDateVn || isOverdue || task.dueDateVn > todayVn ? (
            <button
              type="button"
              onClick={() => onQuickSetDueDate(task, todayVn, 'hôm nay')}
              className="relative min-h-8 px-2.5 rounded-md border border-border bg-bg text-[11px] font-medium text-ink-secondary before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] sm:before:hidden hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg cursor-pointer transition-colors"
              title="Đưa vào danh sách Hôm nay"
            >
              Hôm nay
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onQuickSetDueDate(task, addDaysVn(todayVn, 1), 'ngày mai')}
              className="relative min-h-8 px-2.5 rounded-md border border-border bg-bg text-[11px] font-medium text-ink-muted before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] sm:before:hidden hover:text-ink hover:bg-surface-2 cursor-pointer transition-colors"
              title="Dời sang ngày mai"
            >
              Dời mai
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
                <p className="text-[11px] font-medium text-ink-muted flex items-center gap-1.5">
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
                {!isDone && canPromoteMit && !task.mitSlot && onPromoteToMit && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onPromoteToMit(task);
                    }}
                    className="w-full min-h-10 sm:min-h-8 px-2 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left"
                  >
                    <ArrowUpRight className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                    <span>Đưa lên việc trọng tâm (MIT)</span>
                  </button>
                )}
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
  const [searchParams, setSearchParams] = useSearchParams();
  const todayVn = useTodayVn();
  const tomorrowVn = addDaysVn(todayVn, 1);
  const weekEndVn = addDaysVn(todayVn, 7);

  const [tab, setTab] = useState<TasksTab>('today');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);

  useEffect(() => {
    const qParam = searchParams.get('q');
    const tabParam = searchParams.get('tab');
    if (!qParam && !tabParam) return;
    if (qParam !== null) {
      setPriorityFilter('all');
      setSearchQuery(qParam);
    }
    if (
      tabParam === 'today' ||
      tabParam === 'inbox' ||
      tabParam === 'upcoming' ||
      tabParam === 'projects'
    ) {
      setTab(tabParam);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    next.delete('tab');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Delayed 5s delete with Undo + keepalive flush on tab close/unmount
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(new Set());
  const deleteTimersRef = useRef<Map<string, number>>(new Map());

  // 2-step arm delete for Projects
  const [armedDeleteProjId, setArmedDeleteProjId] = useState<string | null>(null);
  const projDeleteTimerRef = useRef<number | null>(null);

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
      if (projDeleteTimerRef.current !== null) {
        window.clearTimeout(projDeleteTimerRef.current);
      }
    };
  }, []);

  // Edit Task Dialog state
  const [editingTask, setEditingTask] = useState<PlannerTask | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>(0);
  const [editProjectId, setEditProjectId] = useState<string>('');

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

  const todayMitTaskIds = useMemo(() => {
    const ids = new Set<string>();
    for (const m of briefingQuery.data?.mits ?? []) {
      if (m.taskId) ids.add(m.taskId);
    }
    return ids;
  }, [briefingQuery.data?.mits]);

  // Live pending counts per tab
  const tabCounts = useMemo(() => {
    let today = 0;
    let inbox = 0;
    let upcoming = 0;
    for (const t of allTasks) {
      if (t.status !== 'todo') continue;
      if (!t.dueDateVn && !t.projectId && !t.scheduledStart) {
        inbox++;
      }
      const isTodayMatch = t.dueDateVn === todayVn || t.scheduledStart?.startsWith(todayVn);
      const overdue = isTaskOverdue(t, todayVn);
      if ((isTodayMatch || overdue) && !todayMitTaskIds.has(t.id)) {
        today++;
      }
      if (
        (t.dueDateVn && t.dueDateVn > todayVn) ||
        (!t.dueDateVn && t.scheduledStart && t.scheduledStart.slice(0, 10) > todayVn)
      ) {
        upcoming++;
      }
    }
    return { today, inbox, upcoming };
  }, [allTasks, todayVn, todayMitTaskIds]);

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
        const isTodayMatch = t.dueDateVn === todayVn || t.scheduledStart?.startsWith(todayVn);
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
  }, [allTasks, priorityFilter, normalizedSearch, tab, todayVn]);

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

  const overdueTodayTasks = useMemo(
    () => (tab === 'today' ? todoTasks.filter((t) => isTaskOverdue(t, todayVn)) : []),
    [tab, todoTasks, todayVn]
  );
  const currentTodayTasks = useMemo(
    () => (tab === 'today' ? todoTasks.filter((t) => !isTaskOverdue(t, todayVn)) : []),
    [tab, todoTasks, todayVn]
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

  const openEditTaskDialog = (task: PlannerTask) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditNotes(task.notes ?? '');
    setEditDueDate(task.dueDateVn ?? '');
    setEditPriority(task.priority);
    setEditProjectId(task.projectId ?? '');
  };

  const handleSaveTaskEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    const trimmed = editTitle.trim();
    if (!trimmed) return;

    const nextDue = editDueDate || null;
    const clearStaleSched = Boolean(
      editingTask.scheduledStart &&
        nextDue !== editingTask.dueDateVn &&
        editingTask.scheduledStart.slice(0, 10) !== nextDue
    );

    updateTask.mutate(
      {
        id: editingTask.id,
        payload: {
          title: trimmed.slice(0, 200),
          notes: editNotes.trim().slice(0, 4000),
          dueDateVn: nextDue,
          priority: editPriority,
          projectId: editProjectId || null,
          ...(clearStaleSched ? { scheduledStart: null, scheduledEnd: null } : {})
        }
      },
      {
        onSuccess: () => {
          toast.success(`Đã cập nhật "${trimmed}"`);
          setEditingTask(null);
        }
      }
    );
  };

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
    canPromoteMit: (briefingQuery.data?.mits?.length ?? 0) < 3,
    onToggleDone: handleToggleDone,
    onEditTask: openEditTaskDialog,
    onQuickSetDueDate: handleQuickSetDueDate,
    onPromoteToMit: handlePromoteTaskToMit,
    onSchedule: handleSchedule,
    onChangePriority: (t: PlannerTask, p: TaskPriority) =>
      updateTask.mutate({ id: t.id, payload: { priority: p } }),
    onRequestDelete: handleRequestDelete
  };

  return (
    <div className="space-y-5">
      <header className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-4 sm:p-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5 min-w-0">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink leading-none">
            Việc &amp; Dự án
          </h1>
          <p className="hidden sm:block text-sm text-ink-secondary">
            Gõ tiếng Việt tự nhiên (VD: &ldquo;mai 9h họp dự án gấp&rdquo;) · Đồng bộ hai chiều với Việc trọng tâm &amp; Lịch.
          </p>
        </div>
        {/* Số đếm đã có ngay trên từng tab bên dưới → ẩn trên mobile để không lặp lại */}
        <div className="hidden sm:flex flex-wrap items-center gap-1.5 font-mono text-xs tabular-nums shrink-0">
          <span className="rounded-full bg-surface/85 dark:bg-surface-2/75 border border-border/80 px-2.5 py-1 text-ink font-medium">
            {tabCounts.today} hôm nay
          </span>
          <span className="rounded-full bg-surface/80 dark:bg-surface-2/65 border border-border/75 px-2.5 py-1 text-ink-secondary">
            {tabCounts.inbox} hộp thư
          </span>
          <span className="rounded-full bg-surface/80 dark:bg-surface-2/65 border border-border/75 px-2.5 py-1 text-ink-secondary">
            {tabCounts.upcoming} sắp tới
          </span>
        </div>
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(v as TasksTab)} className="space-y-4">
        {/* View Tabs FIRST right below header, with live pending counts */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="overflow-x-auto scrollbar-none scroll-fade-x -mx-1 px-1">
            <TabsList className="w-max sm:w-fit">
              <TabsTrigger value="today" className="gap-1.5 px-2.5 sm:px-3">
                <span>Hôm nay</span>
                {tabCounts.today > 0 && (
                  <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-[10px] tabular-nums text-ink-secondary">
                    {tabCounts.today}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="inbox" className="gap-1.5 px-2.5 sm:px-3">
                <span>Hộp thư</span>
                {tabCounts.inbox > 0 && (
                  <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-[10px] tabular-nums text-ink-secondary">
                    {tabCounts.inbox}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="upcoming" className="gap-1.5 px-2.5 sm:px-3">
                <span>Sắp tới</span>
                {tabCounts.upcoming > 0 && (
                  <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-[10px] tabular-nums text-ink-secondary">
                    {tabCounts.upcoming}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="projects" className="gap-1.5 px-2.5 sm:px-3">
                <span>Dự án</span>
                <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-[10px] tabular-nums text-ink-secondary">
                  {activeProjects.length}/3
                </span>
              </TabsTrigger>
            </TabsList>
          </div>
        </div>

        {/* Cohesive Composer Box (hidden on Dự án tab) */}
        {tab !== 'projects' && (
          <div className="space-y-3">
            <QuickAddBar
              defaultDueDateVn={
                tab === 'today' ? todayVn : tab === 'upcoming' ? tomorrowVn : null
              }
            />

            {/* Single compact Search + Priority Select row */}
            <div className="flex flex-row items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Tìm công việc"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm việc theo tên, ghi chú…"
                  className="pl-8 pr-10 sm:pr-8 h-11 sm:h-8 bg-surface text-base sm:text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Xoá từ khoá tìm kiếm"
                    className="absolute right-1 sm:right-2 top-1/2 -translate-y-1/2 size-10 sm:size-6 rounded flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <Select
                selectSize="sm"
                aria-label="Lọc theo mức ưu tiên"
                wrapperClassName="w-32 sm:w-44 shrink-0"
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
          </div>
        )}

        {/* Today, Inbox, Upcoming */}
        {(['today', 'inbox', 'upcoming'] as const).map((tKey) => (
          <TabsContent key={tKey} value={tKey} className="pt-1 space-y-5">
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
                <Skeleton className="h-14 w-5/6 rounded-lg" />
              </div>
            ) : tasksQuery.isError ? (
              <ErrorState
                title="Không tải được danh sách công việc"
                onRetry={() => void tasksQuery.refetch()}
              />
            ) : (
              <div className="space-y-4">
                {todoTasks.length === 0 ? (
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
                  ) : tKey === 'today' && (briefingQuery.data?.mits?.length ?? 0) > 0 ? null : (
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
                        <div className="space-y-2">
                          {overdueTodayTasks.map((task) => (
                            <TaskRowInner
                              key={task.id}
                              task={task}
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
                        <div className="space-y-2">
                          {currentTodayTasks.map((task, idx) => (
                            <SortableTaskRow
                              key={task.id}
                              task={task}
                              index={idx}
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
                      <div key={group.key} className="space-y-2">
                        <div className="flex items-center gap-2 px-0.5">
                          <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-ink-muted">
                            {group.label}
                          </h2>
                          <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                            ({group.tasks.length})
                          </span>
                        </div>
                        <div className="space-y-2">
                          {group.tasks.map((task) => (
                            <TaskRowInner
                              key={task.id}
                              task={task}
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
                    <div className="space-y-2">
                      {todoTasks.map((task, idx) => (
                        <SortableTaskRow
                          key={task.id}
                          task={task}
                          index={idx}
                          projectTitle={
                            task.projectId ? projectMap.get(task.projectId) : undefined
                          }
                          {...rowSharedProps}
                        />
                      ))}
                    </div>
                  </DragDropProvider>
                )}

                {doneTasks.length > 0 && (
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
                            {...rowSharedProps}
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
        <TabsContent value="projects" className="pt-1 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                Dự án đang chạy ({activeProjects.length}/3)
              </h2>
              <p className="text-xs text-ink-muted">
                Giới hạn tối đa 3 dự án chạy song song để giữ tập trung.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setProjectDialogOpen(true)}
              className="min-h-10 sm:min-h-9 shrink-0"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Dự án mới</span>
            </Button>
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
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-ink-muted">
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
                                'h-full rounded-full transition-all duration-180',
                                progressPct === 100 ? 'bg-status-success' : 'bg-accent'
                              )}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {linkedTasks.length > 0 && (
                        <div className="border-t border-border pt-2.5 space-y-1.5">
                          {linkedTasks.map((t) => {
                            const done = t.status === 'done';
                            return (
                              <div
                                key={t.id}
                                className="flex items-center justify-between gap-2 text-xs rounded-md bg-bg px-2.5 py-1.5 border border-border/70"
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <Checkbox
                                    aria-label={`Hoàn thành việc ${t.title}`}
                                    checked={done}
                                    onCheckedChange={() => handleToggleDone(t)}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => openEditTaskDialog(t)}
                                    className={cn(
                                      'truncate font-medium text-left hover:text-accent cursor-pointer',
                                      done ? 'line-through text-ink-muted' : 'text-ink'
                                    )}
                                  >
                                    {t.title}
                                  </button>
                                </div>
                                {t.dueDateVn && (
                                  <span className="font-mono text-[11px] text-ink-muted shrink-0">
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

      {/* Edit Task Dialog */}
      <Dialog
        open={Boolean(editingTask)}
        onOpenChange={(open) => {
          if (!open) setEditingTask(null);
        }}
      >
        <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-semibold text-ink">
              Chỉnh sửa công việc
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveTaskEdit} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="edit-task-title">Tiêu đề</Label>
              <Input
                id="edit-task-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                maxLength={200}
                autoFocus
                className="bg-bg"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="edit-task-notes">Ghi chú</Label>
              <Textarea
                id="edit-task-notes"
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Chi tiết, link tài liệu, checklist nhỏ…"
                className="bg-bg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="edit-task-due">Ngày hạn</Label>
                  {editDueDate && (
                    <button
                      type="button"
                      onClick={() => setEditDueDate('')}
                      className="text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Xoá ngày
                    </button>
                  )}
                </div>
                <Input
                  id="edit-task-due"
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="bg-bg font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="edit-task-prio">Mức ưu tiên</Label>
                <Select
                  id="edit-task-prio"
                  value={String(editPriority)}
                  onChange={(e) => setEditPriority(Number(e.target.value) as TaskPriority)}
                >
                  <option value="0">Thường</option>
                  <option value="1">Trung bình</option>
                  <option value="2">Cao</option>
                  <option value="3">Gấp</option>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="edit-task-project">Dự án</Label>
              <Select
                id="edit-task-project"
                value={editProjectId}
                onChange={(e) => setEditProjectId(e.target.value)}
              >
                <option value="">Không thuộc dự án</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </Select>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingTask(null)}
                disabled={updateTask.isPending}
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={updateTask.isPending || !editTitle.trim()}>
                {updateTask.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Project Dialog */}
      <Dialog open={projectDialogOpen} onOpenChange={setProjectDialogOpen}>
        <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-semibold text-ink">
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
