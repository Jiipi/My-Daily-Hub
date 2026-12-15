import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Link2,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2
} from 'lucide-react';
import { formatFocusClock, useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RingProgress } from '@/components/ui/ring-progress';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { DailyMit, PlannerTask, ProjectWip } from '../../../shared/types';
import { useDeleteMit, useToggleMit, useUpsertMit } from './queries';

export interface RoadmapMitSuggestion {
  id: string;
  tag: string;
  text: string;
}

interface MitBlockProps {
  mits: DailyMit[];
  tasks: PlannerTask[];
  activeProjects: ProjectWip[];
  dateVn?: string;
  isToday?: boolean;
  loading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  yesterdayNextStep?: string;
  roadmapSuggestions?: RoadmapMitSuggestion[];
  compact?: boolean;
}

const AUTO_CREATE_TASK_OPTION = '__auto__';

export function MitBlock({
  mits,
  tasks,
  activeProjects,
  dateVn,
  isToday = true,
  loading = false,
  isError = false,
  onRetry,
  yesterdayNextStep,
  roadmapSuggestions = [],
  compact = false
}: MitBlockProps) {
  const upsertMit = useUpsertMit();
  const toggleMit = useToggleMit();
  const deleteMit = useDeleteMit();
  const { session, startFocus, togglePause } = useFocusTimer();

  const [editingSlot, setEditingSlot] = useState<1 | 2 | 3 | null>(null);
  const [openMenuSlot, setOpenMenuSlot] = useState<1 | 2 | 3 | null>(null);
  const [title, setTitle] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState<string>(AUTO_CREATE_TASK_OPTION);
  const [projectId, setProjectId] = useState<string>('');

  useEffect(() => {
    setEditingSlot(null);
    setOpenMenuSlot(null);
    setTitle('');
    setLinkedTaskId(AUTO_CREATE_TASK_OPTION);
    setProjectId('');
  }, [dateVn]);

  const bySlot = new Map<1 | 2 | 3, DailyMit>();
  for (const m of mits) bySlot.set(m.slot, m);

  const doneCount = mits.filter((m) => m.status === 'done').length;
  const totalSlots = mits.length || 3;
  const pct = mits.length > 0 ? Math.round((doneCount / mits.length) * 100) : 0;
  const locked = loading || isError;

  const startEdit = (slot: 1 | 2 | 3) => {
    if (locked) return;
    const existing = bySlot.get(slot);
    setEditingSlot(slot);
    setTitle(existing?.title ?? '');
    setLinkedTaskId(existing ? (existing.taskId ?? '') : AUTO_CREATE_TASK_OPTION);
    setProjectId(existing?.projectId ?? '');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (locked || !editingSlot || !title.trim()) return;
    const isExistingSlot = bySlot.has(editingSlot);
    const isAutoCreate = linkedTaskId === AUTO_CREATE_TASK_OPTION;
    upsertMit.mutate(
      {
        slot: editingSlot,
        title: title.trim(),
        dateVn,
        projectId: projectId || null,
        taskId: isAutoCreate ? null : linkedTaskId || null,
        preserveStatus: isExistingSlot,
        autoCreateTask: isAutoCreate
      },
      {
        onSuccess: () => {
          setEditingSlot(null);
          setTitle('');
          setLinkedTaskId(AUTO_CREATE_TASK_OPTION);
          setProjectId('');
        }
      }
    );
  };

  const handleSelectTask = (tid: string) => {
    setLinkedTaskId(tid);
    const found = tasks.find((t) => t.id === tid);
    if (found) {
      if (!title.trim()) setTitle(found.title);
      if (found.projectId) setProjectId(found.projectId);
    }
  };

  const handleUseYesterdayPlan = () => {
    if (locked) return;
    const clean = yesterdayNextStep?.trim();
    if (!clean) return;
    upsertMit.mutate({
      slot: 1,
      title: clean.slice(0, 160),
      dateVn,
      projectId: null,
      taskId: null,
      autoCreateTask: true
    });
  };

  const showYesterdayPrompt =
    !locked &&
    isToday &&
    !bySlot.has(1) &&
    Boolean(yesterdayNextStep && yesterdayNextStep.trim().length >= 2);

  return (
    <Card className="min-w-0 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-accent via-accent/65 to-transparent"
      />
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2.5 flex-wrap min-w-0">
          <span className="font-display text-lg font-semibold tracking-tight">Việc trọng tâm (MIT)</span>
          {!isToday && dateVn && (
            <Badge variant="outline" className="font-mono text-[10px]">
              {formatDdMmVn(dateVn)}
            </Badge>
          )}
        </CardTitle>
        <div className="flex items-center gap-2 shrink-0">
          <RingProgress
            value={pct}
            size={28}
            strokeWidth={3}
            tone={doneCount === mits.length && mits.length > 0 ? 'success' : 'accent'}
            ariaLabel={`Tiến độ việc trọng tâm ${doneCount} trên ${totalSlots}`}
          />
          <Badge
            variant={doneCount === mits.length && mits.length > 0 ? 'default' : 'outline'}
            className="font-mono shrink-0"
          >
            {doneCount}/{totalSlots}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-2">
        {loading ? (
          <div role="status" className="space-y-2" aria-busy="true" aria-label="Đang tải việc trọng tâm">
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        ) : isError ? (
          <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs text-status-danger-fg">
              <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Không tải được MIT. Tạm khoá chỉnh sửa để tránh ghi đè.</span>
            </div>
            {onRetry && (
              <Button type="button" size="sm" variant="outline" onClick={onRetry} className="shrink-0 bg-surface">
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Thử lại</span>
              </Button>
            )}
          </div>
        ) : (
          <>
            {showYesterdayPrompt && (
              <div className="rounded-lg border border-accent/35 bg-accent-soft/40 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] font-medium text-accent-soft-fg">Tối qua ghi cho sáng nay:</p>
                  <p className="text-xs font-medium text-ink break-words">{yesterdayNextStep}</p>
                </div>
                <Button
                  type="button"
                  size="xs"
                  disabled={upsertMit.isPending}
                  onClick={handleUseYesterdayPlan}
                  className="shrink-0 self-start sm:self-center"
                >
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                  <span>Chốt MIT #1</span>
                </Button>
              </div>
            )}

            {([1, 2, 3] as const).map((slot) => {
              const mit = bySlot.get(slot);
              if (editingSlot === slot) {
                return (
                  <form
                    key={slot}
                    onSubmit={handleSave}
                    className="rounded-lg border border-accent/45 bg-surface-2/60 p-3 space-y-2.5"
                  >
                    <div className="space-y-1">
                      <Label htmlFor={`mit-title-${slot}`} className="text-xs">
                        MIT #{slot}
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          id={`mit-title-${slot}`}
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="Gõ việc trọng tâm rồi nhấn Enter…"
                          autoFocus
                          className="h-10 sm:h-9 bg-surface"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={upsertMit.isPending || !title.trim()}
                          className="h-10 sm:h-9 shrink-0 px-3"
                        >
                          Lưu MIT #{slot}
                        </Button>
                      </div>
                    </div>

                    {roadmapSuggestions.length > 0 && !title.trim() && (
                      <div className="flex flex-wrap gap-1">
                        {roadmapSuggestions.slice(0, 4).map((sug) => (
                          <button
                            key={sug.id}
                            type="button"
                            onClick={() => setTitle(`[${sug.tag}] ${sug.text}`.slice(0, 160))}
                            className="rounded border border-border bg-surface hover:bg-accent-soft hover:border-accent/40 px-2 py-1 text-[11px] text-ink-secondary hover:text-ink transition-colors cursor-pointer text-left"
                          >
                            <span className="font-mono text-accent mr-1">{sug.tag}</span>
                            {sug.text.length > 48 ? `${sug.text.slice(0, 48)}…` : sug.text}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                      <div className="space-y-1">
                        <Label htmlFor={`mit-task-${slot}`} className="text-[11px] text-ink-muted">
                          Liên kết việc (tuỳ chọn)
                        </Label>
                        <Select
                          id={`mit-task-${slot}`}
                          selectSize="sm"
                          value={linkedTaskId}
                          onChange={(e) => handleSelectTask(e.target.value)}
                        >
                          <option value={AUTO_CREATE_TASK_OPTION}>Tự tạo &amp; đồng bộ Việc mới</option>
                          <option value="">Không liên kết</option>
                          {tasks
                            .filter((t) => t.status === 'todo' || t.id === linkedTaskId)
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.title}
                              </option>
                            ))}
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`mit-proj-${slot}`} className="text-[11px] text-ink-muted">
                          Dự án (tuỳ chọn)
                        </Label>
                        <Select
                          id={`mit-proj-${slot}`}
                          selectSize="sm"
                          value={projectId}
                          onChange={(e) => setProjectId(e.target.value)}
                        >
                          <option value="">Không gắn dự án</option>
                          {activeProjects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                    <div className="flex items-center justify-end">
                      <Button type="button" size="xs" variant="ghost" onClick={() => setEditingSlot(null)}>
                        Huỷ
                      </Button>
                    </div>
                  </form>
                );
              }

              if (!mit) {
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => startEdit(slot)}
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-dashed border-border hover:border-accent/60 hover:bg-surface-2/50 px-3 py-2 text-left text-xs text-ink-muted flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    <span>Chọn việc trọng tâm MIT #{slot}…</span>
                  </button>
                );
              }

              const isDone = mit.status === 'done';
              const isFocusingThis = session.active && session.targetId === mit.id;

              return (
                <div
                  key={mit.id}
                  data-testid={`mit-slot-${slot}`}
                  className={cn(
                    'rounded-lg border bg-bg px-3 py-2 flex items-start gap-2 transition-colors',
                    isFocusingThis
                      ? 'border-accent/60 bg-accent-soft/25'
                      : isDone
                        ? 'border-border bg-surface-2/50'
                        : 'border-border hover:border-border-strong'
                  )}
                >
                  <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer py-0.5 min-h-10 sm:min-h-8">
                    <Checkbox
                      className="mt-0.5"
                      aria-label={`Đánh dấu MIT #${slot}: ${mit.title}`}
                      checked={isDone}
                      onCheckedChange={(v) =>
                        toggleMit.mutate({ id: mit.id, status: v ? 'done' : 'todo' })
                      }
                    />
                    <span className="flex-1 min-w-0 text-left">
                      <span
                        className={cn(
                          'text-sm font-medium block line-clamp-2 break-words leading-snug transition-colors',
                          isDone ? 'line-through text-ink-muted' : 'text-ink'
                        )}
                      >
                        {mit.title}
                      </span>
                      {!compact && (mit.projectTitle || mit.taskId) && (
                        <span className="inline-flex items-center gap-1.5 flex-wrap text-[11px] text-ink-muted mt-1">
                          {mit.projectTitle && <span>{mit.projectTitle}</span>}
                          {mit.taskId && (
                            <span className="inline-flex items-center gap-0.5 text-accent">
                              <Link2 className="size-3" />
                              Đã gắn việc
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isDone && isToday && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isFocusingThis) togglePause();
                          else startFocus({ label: mit.title, minutes: 25, targetId: mit.id });
                        }}
                        aria-label={
                          isFocusingThis
                            ? session.running
                              ? `Tạm dừng tập trung MIT #${slot}`
                              : `Tiếp tục tập trung MIT #${slot}`
                            : `Bắt đầu 25 phút tập trung cho MIT #${slot}`
                        }
                        title={isFocusingThis ? 'Tạm dừng / Tiếp tục' : 'Tập trung 25 phút'}
                        className={cn(
                          'min-h-10 sm:min-h-7 px-2 rounded-md border text-[11px] font-mono inline-flex items-center gap-1 transition-colors cursor-pointer',
                          isFocusingThis
                            ? 'border-accent bg-accent text-accent-fg font-semibold'
                            : 'border-border bg-surface text-ink-muted hover:text-accent hover:border-accent/50'
                        )}
                      >
                        {isFocusingThis && session.running ? (
                          <Pause className="size-3" aria-hidden="true" />
                        ) : (
                          <Play className="size-3" aria-hidden="true" />
                        )}
                        <span className="tabular-nums">
                          {isFocusingThis ? formatFocusClock(session.remainingSec) : '25p'}
                        </span>
                      </button>
                    )}

                    <span className="font-mono text-[11px] text-ink-muted hidden sm:inline">#{slot}</span>
                    <Popover
                      open={openMenuSlot === slot}
                      onOpenChange={(open) => setOpenMenuSlot(open ? slot : null)}
                    >
                      <PopoverTrigger
                        render={
                          <button
                            type="button"
                            aria-label={`Tuỳ chọn MIT #${slot}`}
                            title="Tuỳ chọn"
                            className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 -mr-1.5 -my-0.5 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-2 cursor-pointer shrink-0"
                          >
                            <MoreHorizontal className="size-4" />
                          </button>
                        }
                      />
                      <PopoverContent className="w-44 p-1.5 space-y-1" align="end">
                        {!isDone && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuSlot(null);
                              startFocus({ label: mit.title, minutes: 50, targetId: mit.id });
                            }}
                            className="w-full min-h-10 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left"
                          >
                            <Play className="size-3.5 text-accent shrink-0" />
                            <span>Tập trung sâu 50p</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuSlot(null);
                            startEdit(slot);
                          }}
                          aria-label={`Sửa MIT #${slot}`}
                          className="w-full min-h-10 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left"
                        >
                          <Pencil className="size-3.5 text-ink-muted shrink-0" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuSlot(null);
                            deleteMit.mutate(mit.id);
                          }}
                          aria-label={`Xoá MIT #${slot}`}
                          className="w-full min-h-10 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft cursor-pointer text-left"
                        >
                          <Trash2 className="size-3.5 shrink-0" />
                          <span>Xoá</span>
                        </button>
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </CardContent>
    </Card>
  );
}
